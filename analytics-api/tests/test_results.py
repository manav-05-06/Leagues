from app.results import load_matches
from training.backfill_results import extract_shots, init_db


def event(home=("12", "5"), away=("7", "2")) -> dict:
    def side(team_id, stats):
        names = ("totalShots", "shotsOnTarget")
        return {
            "team": {"id": team_id},
            "statistics": [
                {"name": n, "displayValue": v} for n, v in zip(names, stats, strict=False)
            ],
        }

    # The away team first: sides are matched by team id, not by order.
    return {"id": "9", "competitions": [{"competitors": [side("2", away), side("1", home)]}]}


def test_extract_shots():
    assert extract_shots(event(), "1") == {
        "match_id": "9",
        "home_shots": 12,
        "home_on_target": 5,
        "away_shots": 7,
        "away_on_target": 2,
    }


def test_extract_shots_rejects_missing_numbers():
    assert extract_shots(event(("0", "0"), ("0", "0")), "1") is None  # not recorded
    assert extract_shots(event(("3", "5")), "1") is None  # more on target than shots
    assert extract_shots(event(("12",)), "1") is None
    assert extract_shots({"id": "9"}, "1") is None


def test_load_matches_with_and_without_shots(tmp_path):
    conn = init_db(tmp_path / "results.db")
    for mid, date in (("b", "2026-02-01"), ("a", "2026-01-01")):
        conn.execute(
            "INSERT INTO matches VALUES (?, 'eng.1', ?, '2025', '1', '2', 'One', 'Two', 1, 0)",
            (mid, date),
        )
    conn.execute("INSERT INTO shots VALUES ('a', 10, 4, 6, 1)")
    a, b = load_matches(conn, "eng.1")
    assert (a["id"], a["home_shots"], a["away_on_target"]) == ("a", 10, 1)
    assert (b["id"], b["home_shots"]) == ("b", None)
    # A database from before shots were stored still loads.
    conn.execute("DROP TABLE shots")
    assert [m["id"] for m in load_matches(conn, "eng.1")] == ["a", "b"]
