"""Accuracy test on past matches, run the way the live site works.

The ratings are refitted every Tuesday, as the weekly refresh does
(.github/workflows/refresh-models.yml), and each match is predicted with the
ratings of that week: nothing from the match itself, or after it, is used.
Matches with a team the ratings don't know yet are left out, as on the site.
"""

import json
import math
import sqlite3
import sys
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np

# Ensure project root in sys.path
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.models.dixon_coles import ARTIFACTS_DIR, DixonColesModel, shot_share
from app.results import load_matches

DB_PATH = Path(__file__).parent.parent / "data" / "results.db"
# The Champions League has far fewer matches than a domestic league, so its
# numbers are less certain; the site's accuracy page says so.
LEAGUES = ["eng.1", "esp.1", "ger.1", "ita.1", "fra.1", "uefa.champions"]


def calculate_rps(p_home: float, p_draw: float, outcome: str) -> float:
    """
    Ranked Probability Score for ordered 3-outcome football match:
    (Home Win, Draw, Away Win)
    """
    p_cum_1 = p_home
    p_cum_2 = p_home + p_draw

    if outcome == "home":
        o_cum_1 = 1.0
        o_cum_2 = 1.0
    elif outcome == "draw":
        o_cum_1 = 0.0
        o_cum_2 = 1.0
    else:  # away
        o_cum_1 = 0.0
        o_cum_2 = 0.0

    return 0.5 * ((p_cum_1 - o_cum_1) ** 2 + (p_cum_2 - o_cum_2) ** 2)


def calculate_brier(p_home: float, p_draw: float, p_away: float, outcome: str) -> float:
    o_h = 1.0 if outcome == "home" else 0.0
    o_d = 1.0 if outcome == "draw" else 0.0
    o_a = 1.0 if outcome == "away" else 0.0
    return ((p_home - o_h) ** 2 + (p_draw - o_d) ** 2 + (p_away - o_a) ** 2) / 3.0


def calculate_log_loss(p_home: float, p_draw: float, p_away: float, outcome: str) -> float:
    p = p_home if outcome == "home" else (p_draw if outcome == "draw" else p_away)
    return -math.log(max(1e-6, p))


OUTCOMES = ("home", "draw", "away")
# The weekly refresh runs on Tuesdays at 04:00 UTC.
REFIT_WEEKDAY = 1
REFIT_HOUR = 4
# Predictions needed before the shrink factor is learned from them.
MIN_SHRINK_SAMPLE = 100


def outcome(match: dict[str, Any]) -> str:
    hg, ag = match["home_goals"], match["away_goals"]
    return "home" if hg > ag else ("draw" if hg == ag else "away")


def last_refit(kickoff: datetime) -> datetime:
    """The weekly refresh before a kick-off."""
    day = kickoff - timedelta(days=(kickoff.weekday() - REFIT_WEEKDAY) % 7)
    refit = day.replace(hour=REFIT_HOUR, minute=0, second=0, microsecond=0)
    return refit if refit <= kickoff else refit - timedelta(days=7)


def result_rates(matches: list[dict[str, Any]]) -> dict[str, float]:
    """How often each result happened in `matches`."""
    results = [outcome(m) for m in matches]
    return {o: results.count(o) / len(results) for o in OUTCOMES}


def shrink(probs: dict[str, float], rates: dict[str, float], k: float) -> dict[str, float]:
    """Pull the chances towards the league's usual rates by `k` (as DixonColesModel does)."""
    mixed = {o: (1.0 - k) * probs[o] + k * rates[o] for o in OUTCOMES}
    total = sum(mixed.values())
    return {o: p / total for o, p in mixed.items()}


def best_shrink(evals: list[tuple[dict[str, float], str]], rates: dict[str, float]) -> float:
    """The shrink factor in [0, 0.5] with the lowest log loss on these predictions."""
    if not evals:
        return 0.0
    p = np.array([[probs[o] for o in OUTCOMES] for probs, _ in evals])
    p = p / p.sum(axis=1, keepdims=True)
    actual = np.array([OUTCOMES.index(result) for _, result in evals])
    base = np.array([rates[o] for o in OUTCOMES])
    picked, usual = p[np.arange(len(p)), actual], base[actual]
    ks = np.round(np.linspace(0.0, 0.5, 51), 2)
    losses = [-np.mean(np.log(np.maximum(1e-6, (1 - k) * picked + k * usual))) for k in ks]
    return float(ks[int(np.argmin(losses))])


def walk_forward(
    matches: list[dict[str, Any]], league: str, min_train: int
) -> tuple[list[dict[str, Any]], int]:
    """Predict every match after the first `min_train`, refitting weekly.

    `matches` are in date order. Returns one entry per predicted match (the
    match, its raw and shrunk chances and its result), and how many were left
    out because a team had no rating yet. The shrink factor of a week is
    learned only from predictions whose results were in by then.
    """
    kickoffs = [datetime.fromisoformat(m["date"]) for m in matches]
    predicted: list[dict[str, Any]] = []
    unrated = 0
    i = min_train
    while i < len(matches):
        refit = last_refit(kickoffs[i])
        train = [m for m, k in zip(matches, kickoffs, strict=True) if k < refit]
        model = DixonColesModel(league=league).fit(train)
        rates = result_rates(train)
        k = (
            best_shrink([(e["raw"], e["actual"]) for e in predicted], rates)
            if len(predicted) >= MIN_SHRINK_SAMPLE
            else 0.0
        )
        week: list[dict[str, Any]] = []
        while i < len(matches) and kickoffs[i] < refit + timedelta(days=7):
            m = matches[i]
            i += 1
            if not {str(m["home_id"]), str(m["away_id"])} <= model.team_indices.keys():
                unrated += 1
                continue
            raw = model.predict_match(m["home_id"], m["away_id"])["win_probability"]
            week.append(
                {"match": m, "raw": raw, "probs": shrink(raw, rates, k), "actual": outcome(m)}
            )
        predicted += week
    return predicted, unrated


def backtest_league(
    conn: sqlite3.Connection, league: str, min_train_matches: int = 380
) -> dict[str, Any]:
    all_matches = load_matches(conn, league)
    n_total = len(all_matches)

    if n_total < min_train_matches + 50:
        # If insufficient matches, split 70/30
        min_train_matches = int(0.7 * n_total)

    print(f"\n--- Backtesting {league} ---")
    predicted, unrated = walk_forward(all_matches, league, min_train_matches)
    print(
        f"First ratings from {min_train_matches} matches, then {len(predicted)} predicted "
        f"with weekly refits ({unrated} left out: a team had no rating yet)"
    )
    test_matches = [e["match"] for e in predicted]

    # For the live model: the league's usual rates, and the shrink factor that
    # did best over every prediction in this test.
    base_rates = {o: round(r, 4) for o, r in result_rates(all_matches).items()}
    best_k = best_shrink([(e["raw"], e["actual"]) for e in predicted], base_rates)
    print(f"Shrink factor for the live model: {best_k:.2f}")

    # A simple comparison: the same chances for every match, from the first ratings' matches.
    start_rates = result_rates(all_matches[:min_train_matches])
    base_h, base_d, base_a = (start_rates[o] for o in OUTCOMES)

    # Update saved ratings file for this league with shrink_k and base_rates
    ratings_file = ARTIFACTS_DIR / f"ratings_{league}.json"
    if ratings_file.exists():
        league_model = DixonColesModel.load(ratings_file)
        league_model.shrink_k = best_k
        league_model.base_rates = base_rates
        league_model.save(ratings_file)
        print(f"Updated {ratings_file.name} with shrink_k={best_k:.2f}")

    # Evaluation metrics
    dc_rps_list, base_rps_list, unif_rps_list = [], [], []
    dc_brier_list, base_brier_list = [], []
    dc_ll_list, base_ll_list = [], []
    model_hits = []
    always_home_hits = []

    calibration_bins = [
        {"bin": f"{i * 20}-{(i + 1) * 20}%", "pred": [], "obs": []} for i in range(5)
    ]

    for e in predicted:
        ph, pd, pa = (e["probs"][o] for o in OUTCOMES)
        actual = e["actual"]

        # Most likely outcome prediction
        if ph >= pd and ph >= pa:
            pred_outcome = "home"
        elif pa >= pd and pa >= ph:
            pred_outcome = "away"
        else:
            pred_outcome = "draw"

        model_hits.append(1.0 if pred_outcome == actual else 0.0)
        always_home_hits.append(1.0 if actual == "home" else 0.0)

        # 1. RPS
        dc_rps_list.append(calculate_rps(ph, pd, actual))
        base_rps_list.append(calculate_rps(base_h, base_d, actual))
        unif_rps_list.append(calculate_rps(1 / 3, 1 / 3, actual))

        # 2. Brier
        dc_brier_list.append(calculate_brier(ph, pd, pa, actual))
        base_brier_list.append(calculate_brier(base_h, base_d, base_a, actual))

        # 3. Log Loss
        dc_ll_list.append(calculate_log_loss(ph, pd, pa, actual))
        base_ll_list.append(calculate_log_loss(base_h, base_d, base_a, actual))

        # Calibration for Home Win probability
        bin_idx = min(4, int(ph * 5))
        calibration_bins[bin_idx]["pred"].append(ph)
        calibration_bins[bin_idx]["obs"].append(1.0 if actual == "home" else 0.0)

    # Summarize calibration
    calib_summary = []
    for b in calibration_bins:
        if b["pred"]:
            mean_pred = float(np.mean(b["pred"]))
            mean_obs = float(np.mean(b["obs"]))
            diff = mean_obs - mean_pred
            calib_summary.append(
                {
                    "bin": b["bin"],
                    "count": len(b["pred"]),
                    "predicted": round(mean_pred, 3),
                    "observed": round(mean_obs, 3),
                    "error": round(diff, 3),
                }
            )

    hit_rate = round(float(np.mean(model_hits)), 4)
    always_home_hit_rate = round(float(np.mean(always_home_hits)), 4)

    results = {
        "league": league,
        # Refitted every week, as the live model is (see the top of this file).
        "method": "weekly_refit",
        # How much of the ratings comes from shots instead of goals (0 = goals only).
        "shot_share": shot_share(league),
        "test_matches": len(test_matches),
        # Dates of the first and last tested match, shown on the site's accuracy page.
        "test_period": {
            "from": test_matches[0]["date"][:10] if test_matches else None,
            "to": test_matches[-1]["date"][:10] if test_matches else None,
        },
        "shrink_k": best_k,
        "base_rates": base_rates,
        "hit_rate": hit_rate,
        "always_home_hit_rate": always_home_hit_rate,
        "dixon_coles": {
            "rps": round(float(np.mean(dc_rps_list)), 4),
            "brier": round(float(np.mean(dc_brier_list)), 4),
            "log_loss": round(float(np.mean(dc_ll_list)), 4),
        },
        "baselines": {
            "league_base_rate": {
                "rps": round(float(np.mean(base_rps_list)), 4),
                "brier": round(float(np.mean(base_brier_list)), 4),
                "log_loss": round(float(np.mean(base_ll_list)), 4),
                "rates": {
                    "home": round(base_h, 3),
                    "draw": round(base_d, 3),
                    "away": round(base_a, 3),
                },
            },
            "uniform": {
                "rps": round(float(np.mean(unif_rps_list)), 4),
            },
        },
        "rps_beats_base_rate": bool(np.mean(dc_rps_list) < np.mean(base_rps_list)),
        "rps_beats_uniform": bool(np.mean(dc_rps_list) < np.mean(unif_rps_list)),
        "calibration": calib_summary,
    }

    print(
        f"Dixon-Coles RPS: {results['dixon_coles']['rps']} vs Base-rate: {results['baselines']['league_base_rate']['rps']} (Beats base rate: {results['rps_beats_base_rate']})"
    )
    print(
        f"Dixon-Coles Brier: {results['dixon_coles']['brier']} vs Base-rate: {results['baselines']['league_base_rate']['brier']}"
    )
    print(f"Hit Rate: {hit_rate * 100:.1f}% vs Always Home: {always_home_hit_rate * 100:.1f}%")
    for cal in calib_summary:
        print(
            f"  Bin {cal['bin']:<8} Pred: {cal['predicted']:.3f} Obs: {cal['observed']:.3f} Err: {cal['error']:+.3f}"
        )

    return results


def run():
    main()


def main():
    if not DB_PATH.exists():
        raise FileNotFoundError(f"{DB_PATH} not found.")

    conn = sqlite3.connect(DB_PATH)
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    all_league_results = {}
    for league in LEAGUES:
        res = backtest_league(conn, league)
        all_league_results[league] = res

        # Save per-league accuracy artifact
        out_file = ARTIFACTS_DIR / f"accuracy_{league}.json"
        with open(out_file, "w", encoding="utf-8") as f:
            json.dump(res, f, indent=2)
        print(f"Saved {out_file}")

    # Save aggregate
    agg_file = ARTIFACTS_DIR / "accuracy_all.json"
    with open(agg_file, "w", encoding="utf-8") as f:
        json.dump(all_league_results, f, indent=2)
    print(f"\nSaved overall accuracy report to {agg_file}")


if __name__ == "__main__":
    main()
