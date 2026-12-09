"""Refresh results, ratings, accuracy and the prediction track record in one go.

The first three steps match POST /admin/refresh; this script also saves
predictions for the coming week's matches (training/record_predictions.py).
It writes the files in the repository, so the result can be committed.
Run weekly by .github/workflows/refresh-models.yml, or by hand from
analytics-api/:

    uv run python -m training.refresh_all
"""

import sqlite3

from app.track_record import build_track_record
from training import backfill_results, backtest, fit_ratings, record_predictions


def summary() -> str:
    conn = sqlite3.connect(backfill_results.DB_PATH)
    rows = conn.execute(
        "SELECT league, count(*), max(date) FROM matches GROUP BY league ORDER BY league"
    ).fetchall()
    lines = ["| League | Matches | Latest result |", "|---|---|---|"]
    lines += [f"| {league} | {count} | {latest[:10]} |" for league, count, latest in rows]

    record = build_track_record(conn)
    conn.close()
    if record["since"]:
        lines.append("")
        lines.append(
            f"Track record since {record['since']}: {record['correct']} of {record['scored']} "
            f"predictions right, {record['awaiting_result']} waiting for a result."
        )
    return "\n".join(lines)


def main() -> None:
    print("1/4 Fetching new results...")
    backfill_results.run()
    print("2/4 Refitting team ratings...")
    fit_ratings.run()
    print("3/4 Re-running the accuracy backtest...")
    backtest.run()
    print("4/4 Saving predictions for the coming week's matches...")
    record_predictions.run()
    print("\n" + summary())


if __name__ == "__main__":
    main()
