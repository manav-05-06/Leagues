"""Save the model's prediction for every match in the next few days.

Run weekly by training/refresh_all.py, after the ratings are refitted. The
saved predictions are scored later by app/track_record.py and shown on the
site's accuracy page.

Rules that keep the record honest:
- only matches that haven't kicked off are saved;
- a prediction already saved for a match is never replaced;
- teams the ratings don't know are skipped (the site shows no prediction for them either).
"""

import sqlite3
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).parent.parent))

import httpx

from app.models.dixon_coles import ARTIFACTS_DIR, DixonColesModel
from app.track_record import ensure_table
from training.backfill_results import DB_PATH, init_db
from training.backtest import LEAGUES

# Long enough to reach the next weekly run, with a day of overlap.
DAYS_AHEAD = 8
SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/scoreboard?dates={month}&limit=500"


def months_between(start: datetime, end: datetime) -> list[str]:
    """ESPN takes a whole month (YYYYMM) but not a date range."""
    months = []
    y, m = start.year, start.month
    while (y, m) <= (end.year, end.month):
        months.append(f"{y}{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return months


def _parse_kickoff(value: str) -> datetime | None:
    try:
        dt = datetime.fromisoformat(value)
    except (ValueError, AttributeError):
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def upcoming_fixture(
    event: dict[str, Any], league: str, now: datetime, until: datetime
) -> dict[str, Any] | None:
    """The fixture's details if it is scheduled and kicks off between now and `until`."""
    comp = (event.get("competitions") or [{}])[0]
    if comp.get("status", {}).get("type", {}).get("state") != "pre":
        return None
    kickoff = _parse_kickoff(str(event.get("date", "")))
    if kickoff is None or not (now < kickoff <= until):
        return None

    sides = {c.get("homeAway"): c.get("team", {}) for c in comp.get("competitors", [])}
    home, away = sides.get("home"), sides.get("away")
    if not home or not away or not home.get("id") or not away.get("id"):
        return None

    return {
        "event_id": str(event.get("id", "")),
        "league": league,
        "kickoff": kickoff.strftime("%Y-%m-%dT%H:%MZ"),
        "home_id": str(home["id"]),
        "away_id": str(away["id"]),
        "home_name": home.get("displayName") or home.get("name") or "Home",
        "away_name": away.get("displayName") or away.get("name") or "Away",
    }


def save_predictions(
    conn: sqlite3.Connection,
    fixtures: list[dict[str, Any]],
    model: DixonColesModel,
    now: datetime,
) -> int:
    """Save a prediction for each fixture not saved before. Returns how many were added."""
    ensure_table(conn)
    added = 0
    with conn:
        for f in fixtures:
            if not f["event_id"]:
                continue
            if f["home_id"] not in model.team_indices or f["away_id"] not in model.team_indices:
                continue
            p = model.predict_match(f["home_id"], f["away_id"])["win_probability"]
            cur = conn.execute(
                """
                INSERT OR IGNORE INTO predictions (
                    event_id, league, kickoff, home_id, away_id, home_name, away_name,
                    p_home, p_draw, p_away, recorded_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f["event_id"],
                    f["league"],
                    f["kickoff"],
                    f["home_id"],
                    f["away_id"],
                    f["home_name"],
                    f["away_name"],
                    p["home"],
                    p["draw"],
                    p["away"],
                    now.strftime("%Y-%m-%dT%H:%MZ"),
                ),
            )
            added += cur.rowcount
    return added


def fetch_fixtures(
    client: httpx.Client, league: str, now: datetime, until: datetime
) -> list[dict[str, Any]]:
    fixtures = []
    for month in months_between(now, until):
        url = SCOREBOARD.format(league=league, month=month)
        try:
            res = client.get(url, timeout=15)
            res.raise_for_status()
            events = res.json().get("events", [])
        except (httpx.HTTPError, ValueError) as exc:
            print(f"  -> Could not fetch {league} fixtures for {month}: {exc}")
            continue
        for ev in events:
            f = upcoming_fixture(ev, league, now, until)
            if f:
                fixtures.append(f)
    return fixtures


def run(now: datetime | None = None, days: int = DAYS_AHEAD) -> int:
    now = now or datetime.now(UTC)
    until = now + timedelta(days=days)
    conn = init_db(DB_PATH)
    total = 0
    headers = {"User-Agent": "Leagues-Analytics/1.0 (Backfill)"}
    with httpx.Client(headers=headers) as client:
        for league in LEAGUES:
            ratings = ARTIFACTS_DIR / f"ratings_{league}.json"
            if not ratings.exists():
                print(f"  -> Skipping {league}: no ratings file.")
                continue
            model = DixonColesModel.load(ratings)
            fixtures = fetch_fixtures(client, league, now, until)
            added = save_predictions(conn, fixtures, model, now)
            print(f"  {league}: {len(fixtures)} upcoming matches, {added} new predictions saved")
            total += added
    conn.close()
    return total


if __name__ == "__main__":
    run()
