"""Track record of real pre-match predictions.

Each week, before the matches are played, training/record_predictions.py saves
the model's win/draw/loss chances for every upcoming match in the
`predictions` table of data/results.db. A saved prediction is never changed.
Once the result is in the `matches` table (same ESPN event id), it is scored
here. Nothing is ever back-filled: only predictions saved before kick-off count.
"""

import sqlite3
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS predictions (
    event_id TEXT PRIMARY KEY,
    league TEXT NOT NULL,
    kickoff TEXT NOT NULL,
    home_id TEXT NOT NULL,
    away_id TEXT NOT NULL,
    home_name TEXT NOT NULL,
    away_name TEXT NOT NULL,
    p_home REAL NOT NULL,
    p_draw REAL NOT NULL,
    p_away REAL NOT NULL,
    recorded_at TEXT NOT NULL
);
"""


def ensure_table(conn: sqlite3.Connection) -> None:
    with conn:
        conn.execute(SCHEMA)


def pick(p_home: float, p_draw: float, p_away: float) -> str:
    """The result the model rates most likely; ties broken as in training/backtest.py."""
    if p_home >= p_draw and p_home >= p_away:
        return "home"
    if p_away >= p_draw and p_away >= p_home:
        return "away"
    return "draw"


def outcome(home_goals: int, away_goals: int) -> str:
    if home_goals > away_goals:
        return "home"
    if home_goals < away_goals:
        return "away"
    return "draw"


def _table_exists(conn: sqlite3.Connection) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'predictions'"
    ).fetchone()
    return row is not None


def build_track_record(conn: sqlite3.Connection, recent: int = 20) -> dict[str, Any]:
    """Score every saved prediction that has a result.

    Returns totals, a per-league breakdown and the `recent` latest scored
    matches. `awaiting_result` counts saved predictions with no result yet
    (not played, or played since the last refresh).
    """
    empty: dict[str, Any] = {
        "since": None,
        "scored": 0,
        "correct": 0,
        "home_correct": 0,
        "awaiting_result": 0,
        "leagues": [],
        "recent": [],
    }
    if not _table_exists(conn):
        return empty

    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        """
        SELECT p.*, m.home_goals, m.away_goals
        FROM predictions p
        LEFT JOIN matches m ON m.id = p.event_id
        ORDER BY p.kickoff DESC, p.event_id
        """
    ).fetchall()
    if not rows:
        return empty

    scored: list[dict[str, Any]] = []
    awaiting = 0
    for r in rows:
        if r["home_goals"] is None or r["away_goals"] is None:
            awaiting += 1
            continue
        predicted = pick(r["p_home"], r["p_draw"], r["p_away"])
        actual = outcome(r["home_goals"], r["away_goals"])
        scored.append(
            {
                "event_id": r["event_id"],
                "league": r["league"],
                "kickoff": r["kickoff"],
                "home_name": r["home_name"],
                "away_name": r["away_name"],
                "win_probability": {
                    "home": round(r["p_home"], 4),
                    "draw": round(r["p_draw"], 4),
                    "away": round(r["p_away"], 4),
                },
                "pick": predicted,
                "home_goals": r["home_goals"],
                "away_goals": r["away_goals"],
                "result": actual,
                "correct": predicted == actual,
            }
        )

    by_league: dict[str, dict[str, Any]] = {}
    for s in scored:
        entry = by_league.setdefault(
            s["league"], {"league": s["league"], "scored": 0, "correct": 0}
        )
        entry["scored"] += 1
        entry["correct"] += int(s["correct"])

    return {
        "since": min(r["recorded_at"] for r in rows)[:10],
        "scored": len(scored),
        "correct": sum(int(s["correct"]) for s in scored),
        "home_correct": sum(int(s["result"] == "home") for s in scored),
        "awaiting_result": awaiting,
        "leagues": sorted(by_league.values(), key=lambda e: e["league"]),
        "recent": scored[:recent],
    }
