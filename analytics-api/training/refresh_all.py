"""Refresh results, ratings and accuracy in one go.

Same steps as POST /admin/refresh, but writes the files in the repository, so
the result can be committed. Run weekly by .github/workflows/refresh-models.yml,
or by hand from analytics-api/:

    uv run python -m training.refresh_all
"""

import sqlite3

from training import backfill_results, backtest, fit_ratings


def summary() -> str:
    conn = sqlite3.connect(backfill_results.DB_PATH)
    rows = conn.execute(
        "SELECT league, count(*), max(date) FROM matches GROUP BY league ORDER BY league"
    ).fetchall()
    conn.close()
    lines = ["| League | Matches | Latest result |", "|---|---|---|"]
    lines += [f"| {league} | {count} | {latest[:10]} |" for league, count, latest in rows]
    return "\n".join(lines)


def main() -> None:
    print("1/3 Fetching new results...")
    backfill_results.run()
    print("2/3 Refitting team ratings...")
    fit_ratings.run()
    print("3/3 Re-running the accuracy backtest...")
    backtest.run()
    print("\n" + summary())


if __name__ == "__main__":
    main()
