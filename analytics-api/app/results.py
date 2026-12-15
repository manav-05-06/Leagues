"""Past matches from data/results.db, as the rating model wants them."""

import sqlite3
from typing import Any


def init_shots(conn: sqlite3.Connection) -> None:
    """Shots per match. A table of its own: the weekly backfill rewrites whole rows of `matches`."""
    with conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS shots (
                match_id TEXT PRIMARY KEY,
                home_shots INTEGER NOT NULL,
                home_on_target INTEGER NOT NULL,
                away_shots INTEGER NOT NULL,
                away_on_target INTEGER NOT NULL
            );
            """
        )


def load_matches(conn: sqlite3.Connection, league: str) -> list[dict[str, Any]]:
    """A league's finished matches in date order. The shot columns are None where unknown."""
    cur = conn.cursor()
    cur.row_factory = sqlite3.Row
    has_shots = cur.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'shots'"
    ).fetchone()
    shots = "s.home_shots, s.home_on_target, s.away_shots, s.away_on_target"
    rows = cur.execute(
        f"""
        SELECT m.id, m.league, m.date, m.season, m.home_id, m.away_id, m.home_name, m.away_name,
               m.home_goals, m.away_goals{", " + shots if has_shots else ""}
        FROM matches m {"LEFT JOIN shots s ON s.match_id = m.id" if has_shots else ""}
        WHERE m.league = ?
        ORDER BY m.date ASC;
        """,
        (league,),
    ).fetchall()
    return [dict(r) for r in rows]
