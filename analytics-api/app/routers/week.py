"""This week's predictions: every match in the next few days in the leagues the
model covers, with its win chances and the reasons behind them.

GET /predict/week?days=7

Matches whose teams the ratings don't know are left out (the site shows no
prediction for them either). A match already saved for the track record (see
app/track_record.py) shows the saved chances and is marked `saved`.
"""

import asyncio
import logging
import sqlite3
from datetime import UTC, datetime, timedelta
from typing import Any

from cachetools import TTLCache
from fastapi import APIRouter, HTTPException, Query, Response

from app.espn.client import get_http_client
from app.reasoning import LEAGUE_LABELS, explain, season_teams
from app.routers.predict import DB_PATH, _predictions_cache, get_or_train_model
from app.track_record import pick
from training.record_predictions import SCOREBOARD, months_between, upcoming_fixture

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/predict", tags=["prediction"])

LEAGUES = ["eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "uefa.champions"]

# The list changes when fixtures are added or a match kicks off: 15 minutes is plenty.
WEEK_CACHE_CONTROL = "public, max-age=300, s-maxage=900, stale-while-revalidate=3600"
_week_cache: TTLCache = TTLCache(maxsize=4, ttl=900)


async def fetch_scoreboard(url: str) -> dict[str, Any]:
    """One month of a league's fixtures from ESPN (replaced in tests)."""
    res = await get_http_client().get(url, timeout=15)
    res.raise_for_status()
    return res.json()


def saved_predictions(event_ids: list[str]) -> dict[str, dict[str, Any]]:
    """Predictions already saved for the track record, by event id."""
    if not event_ids or not DB_PATH.exists():
        return {}
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        marks = ",".join("?" * len(event_ids))
        rows = conn.execute(
            f"SELECT event_id, p_home, p_draw, p_away, recorded_at FROM predictions WHERE event_id IN ({marks})",
            event_ids,
        ).fetchall()
    except sqlite3.Error:  # no predictions table yet
        return {}
    finally:
        conn.close()
    return {r["event_id"]: dict(r) for r in rows}


def _team(event: dict[str, Any], side: str) -> dict[str, str]:
    comp = (event.get("competitions") or [{}])[0]
    for c in comp.get("competitors", []):
        if c.get("homeAway") == side:
            t = c.get("team", {})
            return {
                "id": str(t.get("id", "")),
                "name": t.get("displayName") or t.get("name") or "",
                "short": t.get("abbreviation") or "",
                "logo": t.get("logo") or "",
                # Kit colours, as hex without the "#" (empty when ESPN has none).
                "color": t.get("color") or "",
                "alt_color": t.get("alternateColor") or "",
            }
    return {"id": "", "name": "", "short": "", "logo": "", "color": "", "alt_color": ""}


def build_match(
    league: str, event: dict[str, Any], fixture: dict[str, Any], now: datetime
) -> dict[str, Any] | None:
    try:
        model = get_or_train_model(league)
    except HTTPException:
        return None
    h_id, a_id = fixture["home_id"], fixture["away_id"]
    if h_id not in model.team_indices or a_id not in model.team_indices:
        return None
    key = (league, h_id, a_id)
    pred = _predictions_cache.get(key)
    if pred is None:
        pred = model.predict_match(h_id, a_id)
    elif hasattr(pred, "model_dump"):
        pred = pred.model_dump()
    pred = {**pred, "home_name": fixture["home_name"], "away_name": fixture["away_name"]}
    reasoning = explain(
        model, pred, season_teams(league, now, DB_PATH), LEAGUE_LABELS.get(league, "the league")
    )
    wp = pred["win_probability"]
    return {
        "event_id": fixture["event_id"],
        "league": league,
        "kickoff": fixture["kickoff"],
        "home": _team(event, "home"),
        "away": _team(event, "away"),
        "win_probability": wp,
        "pick": pick(wp["home"], wp["draw"], wp["away"]),
        "expected_goals": pred["expected_goals"],
        "top_score": (pred.get("top_scores") or [None])[0],
        "over_25": pred.get("over_25"),
        "btts": pred.get("btts"),
        "reasoning": reasoning,
        "saved": False,
    }


async def build_week(now: datetime, days: int) -> dict[str, Any]:
    until = now + timedelta(days=days)
    jobs = [
        (league, SCOREBOARD.format(league=league, month=m))
        for league in LEAGUES
        for m in months_between(now, until)
    ]
    answers = await asyncio.gather(
        *(fetch_scoreboard(url) for _, url in jobs), return_exceptions=True
    )

    failed = 0
    seen: set[str] = set()
    matches: list[dict[str, Any]] = []
    for (league, url), data in zip(jobs, answers, strict=True):
        if isinstance(data, BaseException):
            logger.warning("Week predictions: could not fetch %s: %s", url, data)
            failed += 1
            continue
        for event in data.get("events", []):
            fixture = upcoming_fixture(event, league, now, until)
            if not fixture or fixture["event_id"] in seen:
                continue
            seen.add(fixture["event_id"])
            match = build_match(league, event, fixture, now)
            if match:
                matches.append(match)

    if failed == len(jobs):
        raise HTTPException(status_code=503, detail="Fixtures are not available right now.")

    # The chances saved for the track record are the ones that will be scored: show those.
    saved = saved_predictions([m["event_id"] for m in matches])
    for m in matches:
        s = saved.get(m["event_id"])
        if s:
            wp = {
                "home": round(s["p_home"], 4),
                "draw": round(s["p_draw"], 4),
                "away": round(s["p_away"], 4),
            }
            m["win_probability"] = wp
            m["pick"] = pick(wp["home"], wp["draw"], wp["away"])
            m["saved"] = True

    matches.sort(key=lambda m: (m["kickoff"], m["league"], m["event_id"]))
    return {
        "generated_at": now.strftime("%Y-%m-%dT%H:%MZ"),
        "from": now.strftime("%Y-%m-%dT%H:%MZ"),
        "to": until.strftime("%Y-%m-%dT%H:%MZ"),
        "days": days,
        "partial": failed > 0,
        "matches": matches,
    }


@router.get("/week")
async def predict_week(response: Response, days: int = Query(7, ge=1, le=10)):
    """Predictions with reasons for every covered match in the next `days` days."""
    cached = _week_cache.get(days)
    if cached is None:
        cached = await build_week(datetime.now(UTC), days)
        # A partial answer (an ESPN request failed) is served but not kept.
        if not cached["partial"]:
            _week_cache[days] = cached
    response.headers["Cache-Control"] = (
        WEEK_CACHE_CONTROL if not cached["partial"] else "public, max-age=0, s-maxage=60"
    )
    return cached
