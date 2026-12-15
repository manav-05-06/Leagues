import sqlite3
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

# Ensure project root in sys.path
sys.path.insert(0, str(Path(__file__).parent.parent))

import httpx

from app.results import init_shots

DATA_DIR = Path(__file__).parent.parent / "data"
DB_PATH = DATA_DIR / "results.db"

TARGET_LEAGUES = [
    "eng.1",  # Premier League
    "esp.1",  # La Liga
    "ger.1",  # Bundesliga
    "ita.1",  # Serie A
    "fra.1",  # Ligue 1
    "uefa.champions",  # Champions League
]

def recent_years(now: datetime | None = None, count: int = 4) -> list[str]:
    """The last `count` calendar years up to this one, e.g. 2023-2026 in 2026.

    Four calendar years cover the last three complete seasons plus the current
    one. Computed, not hard-coded, so the weekly refresh keeps finding new
    matches after the year changes.
    """
    year = (now or datetime.now(UTC)).year
    return [str(y) for y in range(year - count + 1, year + 1)]


YEARS_TO_FETCH = recent_years()


def init_db(db_path: Path = DB_PATH) -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    with conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS matches (
                id TEXT PRIMARY KEY,
                league TEXT NOT NULL,
                date TEXT NOT NULL,
                season TEXT NOT NULL,
                home_id TEXT NOT NULL,
                away_id TEXT NOT NULL,
                home_name TEXT NOT NULL,
                away_name TEXT NOT NULL,
                home_goals INTEGER NOT NULL,
                away_goals INTEGER NOT NULL
            );
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_matches_league ON matches(league);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_matches_date ON matches(date);")
    init_shots(conn)
    return conn


def extract_shots(event: dict[str, Any], home_id: str) -> dict[str, Any] | None:
    """Each side's shots and shots on target, or None if the feed doesn't have them."""
    competitors = (event.get("competitions") or [{}])[0].get("competitors") or []
    found: dict[str, int] = {}
    for c in competitors[:2]:
        side = "home" if str(c.get("team", {}).get("id", "")) == home_id else "away"
        stats = {s.get("name"): s.get("displayValue") for s in c.get("statistics") or []}
        try:
            shots, on_target = int(stats["totalShots"]), int(stats["shotsOnTarget"])
        except (KeyError, TypeError, ValueError):
            return None
        if not 0 <= on_target <= shots:
            return None
        found[f"{side}_shots"], found[f"{side}_on_target"] = shots, on_target
    # A match without a single shot means the numbers weren't recorded.
    if len(found) != 4 or found["home_shots"] + found["away_shots"] == 0:
        return None
    return {"match_id": str(event.get("id", "")), **found}


def extract_match(event: dict[str, Any], league_slug: str) -> dict[str, Any] | None:
    event_id = str(event.get("id", ""))
    date_str = str(event.get("date", ""))
    season_info = event.get("season", {})
    season_year = str(season_info.get("year", ""))
    season_slug = season_info.get("slug") or season_year

    competitions = event.get("competitions", [{}])
    comp = competitions[0] if competitions else {}
    status_type = comp.get("status", {}).get("type", {})
    status_state = status_type.get("state", "")
    is_completed = status_type.get("completed", False)

    # Only include completed matches with scores and dates in the past
    if not is_completed or status_state != "post":
        return None

    try:
        match_dt = datetime.fromisoformat(date_str)
        if match_dt.tzinfo is None:
            match_dt = match_dt.replace(tzinfo=UTC)
        if match_dt > datetime.now(UTC):
            return None
    except (ValueError, TypeError):
        pass

    competitors = comp.get("competitors", [])
    if len(competitors) < 2:
        return None

    home_comp = next((c for c in competitors if c.get("homeAway") == "home"), None)
    away_comp = next((c for c in competitors if c.get("homeAway") == "away"), None)

    if not home_comp or not away_comp:
        home_comp, away_comp = competitors[0], competitors[1]

    home_id = str(home_comp.get("team", {}).get("id", ""))
    away_id = str(away_comp.get("team", {}).get("id", ""))
    home_name = home_comp.get("team", {}).get("displayName") or home_comp.get("team", {}).get(
        "name", "Home"
    )
    away_name = away_comp.get("team", {}).get("displayName") or away_comp.get("team", {}).get(
        "name", "Away"
    )

    try:
        home_goals = int(home_comp.get("score", 0))
        away_goals = int(away_comp.get("score", 0))
    except (ValueError, TypeError):
        return None

    if not home_id or not away_id:
        return None

    return {
        "id": event_id,
        "league": league_slug,
        "date": date_str,
        "season": season_slug,
        "home_id": home_id,
        "away_id": away_id,
        "home_name": home_name,
        "away_name": away_name,
        "home_goals": home_goals,
        "away_goals": away_goals,
    }


def backfill_league(
    league_slug: str,
    conn: sqlite3.Connection,
    client: httpx.Client,
    years: list[str] = YEARS_TO_FETCH,
) -> int:
    inserted_or_updated = 0
    print(f"Fetching results for {league_slug}...")

    for year in years:
        url = f"https://site.api.espn.com/apis/site/v2/sports/soccer/{league_slug}/scoreboard?dates={year}&limit=500"
        try:
            res = client.get(url, timeout=15)
            if res.status_code != 200:
                print(f"  -> HTTP {res.status_code} for {year}")
                continue
            data = res.json()
            events = data.get("events", [])

            for ev in events:
                match_data = extract_match(ev, league_slug)
                if match_data:
                    with conn:
                        conn.execute(
                            """
                            INSERT OR REPLACE INTO matches (
                                id, league, date, season, home_id, away_id,
                                home_name, away_name, home_goals, away_goals
                            ) VALUES (
                                :id, :league, :date, :season, :home_id, :away_id,
                                :home_name, :away_name, :home_goals, :away_goals
                            )
                            """,
                            match_data,
                        )
                        shots = extract_shots(ev, match_data["home_id"])
                        if shots:
                            conn.execute(
                                """
                                INSERT OR REPLACE INTO shots (
                                    match_id, home_shots, home_on_target, away_shots, away_on_target
                                ) VALUES (
                                    :match_id, :home_shots, :home_on_target,
                                    :away_shots, :away_on_target
                                )
                                """,
                                shots,
                            )
                        inserted_or_updated += 1
        except Exception as e:  # noqa: BLE001
            print(f"  -> Failed to fetch {league_slug} {year}: {e}")

    return inserted_or_updated


def clean_invalid_matches(conn: sqlite3.Connection) -> int:
    """Delete matches with future dates or uncompleted status from results.db."""
    now_iso = datetime.now(UTC).isoformat()
    with conn:
        cur = conn.execute(
            "DELETE FROM matches WHERE date > :now",
            {"now": now_iso},
        )
        deleted = cur.rowcount
    if deleted > 0:
        print(f"Cleaned {deleted} invalid/future matches from database.")
    return deleted


def run():
    conn = init_db()
    clean_invalid_matches(conn)
    headers = {"User-Agent": "Leagues-Analytics/1.0 (Backfill)"}
    with httpx.Client(headers=headers) as client:
        for league in TARGET_LEAGUES:
            backfill_league(league, conn, client)


def main():
    conn = init_db()
    headers = {"User-Agent": "Leagues-Analytics/1.0 (Backfill)"}
    with httpx.Client(headers=headers) as client:
        for league in TARGET_LEAGUES:
            backfill_league(league, conn, client)

    # Verification checks
    cur = conn.cursor()
    cur.execute("SELECT league, count(*), count(distinct season) FROM matches GROUP BY league;")
    rows = cur.fetchall()
    print("\n--- Backfill Summary (data/results.db) ---")
    for r in rows:
        print(f"League: {r[0]:<16} Matches: {r[1]:<6} Seasons: {r[2]}")

    # Step 14 check: Premier League count
    cur.execute("SELECT count(*) FROM matches WHERE league = 'eng.1';")
    pl_count = cur.fetchone()[0]
    print(f"\nPremier League Total Matches in DB: {pl_count}")


if __name__ == "__main__":
    main()
