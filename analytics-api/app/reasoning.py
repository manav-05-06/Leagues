"""Why the model predicts what it does, in plain sentences.

The Dixon-Coles model knows four things about a match: each team's attack
rating, each team's defence rating, the league's home advantage, and (from
those) the expected goals. Everything said here comes from those numbers, so
the reasons are the model's real reasons, not a story written afterwards.
The model doesn't know about injuries, suspensions or rotation: the site says
so next to the reasons.
"""

import math
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.models.dixon_coles import DixonColesModel

LEAGUE_LABELS = {
    "eng.1": "the Premier League",
    "esp.1": "LaLiga",
    "ita.1": "Serie A",
    "ger.1": "the Bundesliga",
    "fra.1": "Ligue 1",
    "uefa.champions": "the Champions League",
}

# This season's teams per league, for "3rd-best attack" (the ratings also hold
# relegated sides). Cleared by the admin refresh.
_season_teams: dict[str, list[str]] = {}


def season_start(now: datetime) -> datetime:
    """1 July of the season under way (European seasons run August to May)."""
    year = now.year if now.month >= 7 else now.year - 1
    return datetime(year, 7, 1, tzinfo=UTC)


def season_teams(league: str, now: datetime, db_path: Path) -> list[str]:
    """Teams with a match in this league since the season began (1 July), from the results database."""
    if league in _season_teams:
        return _season_teams[league]
    teams: list[str] = []
    if db_path.exists():
        since = season_start(now).strftime("%Y-%m-%d")
        conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        try:
            rows = conn.execute(
                "SELECT home_id, away_id FROM matches WHERE league = ? AND date >= ?",
                (league, since),
            ).fetchall()
        except sqlite3.Error:
            rows = []
        finally:
            conn.close()
        teams = list(dict.fromkeys(str(t) for row in rows for t in row))
    _season_teams[league] = teams
    return teams


def ordinal(n: int) -> str:
    if 10 <= n % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def ranks(model: DixonColesModel, team_ids: list[str]) -> dict[str, dict[str, int]]:
    """Attack and defence rank (1 = best) of each team among `team_ids` the model knows."""
    known = [t for t in dict.fromkeys(team_ids) if t in model.team_indices]

    def order(values: list[float]) -> dict[str, int]:
        pairs = sorted(zip(known, values, strict=True), key=lambda p: p[1], reverse=True)
        return {t: i + 1 for i, (t, _) in enumerate(pairs)}

    attack = order([float(model.attack[model.team_indices[t]]) for t in known])
    # A higher defence rating means fewer goals conceded (lambda = exp(attack - defence + home)).
    defence = order([float(model.defence[model.team_indices[t]]) for t in known])
    return {t: {"attack": attack[t], "defence": defence[t], "of": len(known)} for t in known}


def _rank_phrase(rank: int, of: int) -> str:
    if rank == 1:
        return "the best"
    if rank == of:
        return "the weakest"
    if rank <= 3:
        return f"the {ordinal(rank)}-best"
    if rank > of - 3:
        return f"the {ordinal(of - rank + 1)}-weakest"
    return f"{ordinal(rank)} of {of}"


def home_boost(model: DixonColesModel, home_id: str, away_id: str) -> float:
    """Expected goals the home side gains from playing at home."""
    hi, ai = model.team_indices.get(home_id), model.team_indices.get(away_id)
    alpha_h = float(model.attack[hi]) if hi is not None else 0.0
    beta_a = float(model.defence[ai]) if ai is not None else 0.0
    neutral = math.exp(alpha_h - beta_a)
    return neutral * (math.exp(model.home_adv) - 1.0)


def whole_percents(wp: dict[str, float]) -> dict[str, int]:
    """Win chances as whole percentages adding up to 100 (largest remainder), as the site shows them."""
    keys = ("home", "draw", "away")
    raw = [max(float(wp.get(k) or 0.0), 0.0) for k in keys]
    total = sum(raw) or 1.0
    exact = [p / total * 100 for p in raw]
    out = [math.floor(x) for x in exact]
    order = sorted(range(3), key=lambda i: exact[i] - out[i], reverse=True)
    for i in order[: 100 - sum(out)]:
        out[i] += 1
    return dict(zip(keys, out, strict=True))


def verdict(pred: dict[str, Any]) -> str:
    """One line: who the model favours and how strongly (same rounding as the site's bar)."""
    p = whole_percents(pred["win_probability"])
    home, away = pred["home_name"], pred["away_name"]
    top = max(p.values())
    if top < 40:
        return f"Too close to call: no result above {top}%, with the draw at {p['draw']}%."
    if p["draw"] == top:
        return f"A draw is the single most likely result ({p['draw']}%)."
    fav, chance = (home, p["home"]) if p["home"] >= p["away"] else (away, p["away"])
    if chance >= 60:
        return f"{fav} are clear favourites: {chance}% to win."
    return f"{fav} are favourites ({chance}%), but far from certain."


def explain(
    model: DixonColesModel,
    pred: dict[str, Any],
    team_ids: list[str],
    league_label: str = "the league",
) -> dict[str, Any]:
    """The verdict and up to four reasons for a prediction from `model.predict_match`.

    `team_ids` are the teams to rank against (this season's league), so
    "3rd-best attack" means among the sides the match is played between.
    """
    home_id, away_id = str(pred["home_id"]), str(pred["away_id"])
    home, away = pred["home_name"], pred["away_name"]
    table = ranks(model, [*team_ids, home_id, away_id])
    h, a = table.get(home_id), table.get(away_id)
    points: list[str] = []

    if h and a:
        of = h["of"]
        # Who is better at each end, and the matchup that decides the home side's goals.
        points.append(
            f"{home}'s attack is rated {_rank_phrase(h['attack'], of)} in {league_label}, "
            f"against {away}'s defence, rated {_rank_phrase(a['defence'], of)}."
        )
        points.append(
            f"{away}'s attack is rated {_rank_phrase(a['attack'], of)}, "
            f"against {home}'s defence, rated {_rank_phrase(h['defence'], of)}."
        )

    boost = home_boost(model, home_id, away_id)
    if boost >= 0.05:
        points.append(
            f"Playing at home is worth about {boost:.1f} extra expected goals to {home} in {league_label}."
        )

    xg = pred["expected_goals"]
    top = (pred.get("top_scores") or [None])[0]
    goals = f"Expected goals: {home} {xg['home']:.1f}, {away} {xg['away']:.1f}"
    if top:
        goals += f". Most likely score {top['score']} ({round(top['prob'] * 100)}%)"
    over = pred.get("over_25")
    if over is not None and (over >= 0.6 or over <= 0.4):
        goals += f"; {round(over * 100)}% chance of 3 or more goals"
    points.append(goals + ".")

    return {
        "verdict": verdict(pred),
        "points": points,
        "ranks": {"home": h, "away": a},
    }
