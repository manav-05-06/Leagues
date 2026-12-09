from datetime import UTC, datetime

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.models.dixon_coles import DixonColesModel
from app.track_record import build_track_record, ensure_table, pick
from training.backfill_results import init_db
from training.record_predictions import months_between, save_predictions, upcoming_fixture

NOW = datetime(2026, 12, 9, 4, 0, tzinfo=UTC)
UNTIL = datetime(2026, 12, 17, 4, 0, tzinfo=UTC)


def event(event_id="1", date="2026-12-13T15:00Z", state="pre", home="10", away="20"):
    return {
        "id": event_id,
        "date": date,
        "competitions": [
            {
                "status": {"type": {"state": state}},
                "competitors": [
                    {"homeAway": "home", "team": {"id": home, "displayName": f"Team {home}"}},
                    {"homeAway": "away", "team": {"id": away, "displayName": f"Team {away}"}},
                ],
            }
        ],
    }


def small_model() -> DixonColesModel:
    matches = [
        {
            "home_id": "10",
            "away_id": "20",
            "home_goals": 3,
            "away_goals": 0,
            "date": "2026-10-01T15:00Z",
        },
        {
            "home_id": "20",
            "away_id": "30",
            "home_goals": 1,
            "away_goals": 1,
            "date": "2026-10-08T15:00Z",
        },
        {
            "home_id": "30",
            "away_id": "10",
            "home_goals": 0,
            "away_goals": 2,
            "date": "2026-10-15T15:00Z",
        },
        {
            "home_id": "10",
            "away_id": "30",
            "home_goals": 2,
            "away_goals": 1,
            "date": "2026-10-22T15:00Z",
        },
        {
            "home_id": "20",
            "away_id": "10",
            "home_goals": 0,
            "away_goals": 1,
            "date": "2026-10-29T15:00Z",
        },
        {
            "home_id": "30",
            "away_id": "20",
            "home_goals": 2,
            "away_goals": 2,
            "date": "2026-11-05T15:00Z",
        },
    ]
    return DixonColesModel(league="eng.1").fit(matches)


def test_months_between_crosses_the_year():
    assert months_between(datetime(2026, 12, 28, tzinfo=UTC), datetime(2027, 1, 5, tzinfo=UTC)) == [
        "202612",
        "202701",
    ]


def test_only_scheduled_matches_inside_the_window_are_kept():
    assert upcoming_fixture(event(), "eng.1", NOW, UNTIL)["kickoff"] == "2026-12-13T15:00Z"
    assert upcoming_fixture(event(state="in"), "eng.1", NOW, UNTIL) is None
    assert (
        upcoming_fixture(event(date="2026-12-09T03:00Z"), "eng.1", NOW, UNTIL) is None
    )  # already started
    assert (
        upcoming_fixture(event(date="2026-12-20T15:00Z"), "eng.1", NOW, UNTIL) is None
    )  # too far ahead


def test_saved_predictions_are_never_replaced_and_unknown_teams_skipped(tmp_path):
    conn = init_db(tmp_path / "results.db")
    model = small_model()
    fixtures = [
        upcoming_fixture(event("1", home="10", away="20"), "eng.1", NOW, UNTIL),
        upcoming_fixture(event("2", home="10", away="999"), "eng.1", NOW, UNTIL),
    ]
    assert save_predictions(conn, fixtures, model, NOW) == 1
    first = conn.execute(
        "SELECT p_home, recorded_at FROM predictions WHERE event_id = '1'"
    ).fetchone()

    later = datetime(2026, 12, 10, tzinfo=UTC)
    assert save_predictions(conn, fixtures, model, later) == 0
    assert (
        conn.execute("SELECT p_home, recorded_at FROM predictions WHERE event_id = '1'").fetchone()
        == first
    )


def test_track_record_scores_only_matches_with_results(tmp_path):
    conn = init_db(tmp_path / "results.db")
    ensure_table(conn)
    rows = [
        # event, kickoff, p_home, p_draw, p_away
        ("1", "2026-12-12T15:00Z", 0.6, 0.25, 0.15),  # picks home, home wins: right
        ("2", "2026-12-13T15:00Z", 0.2, 0.3, 0.5),  # picks away, draw: wrong
        ("3", "2026-12-20T15:00Z", 0.4, 0.3, 0.3),  # not played yet
    ]
    with conn:
        for eid, kickoff, ph, pd, pa in rows:
            conn.execute(
                "INSERT INTO predictions VALUES (?, 'eng.1', ?, '10', '20', 'A', 'B', ?, ?, ?, '2026-12-09T04:00Z')",
                (eid, kickoff, ph, pd, pa),
            )
        conn.execute(
            "INSERT INTO matches VALUES ('1', 'eng.1', '2026-12-12T15:00Z', '2026', '10', '20', 'A', 'B', 2, 0)"
        )
        conn.execute(
            "INSERT INTO matches VALUES ('2', 'eng.1', '2026-12-13T15:00Z', '2026', '10', '20', 'A', 'B', 1, 1)"
        )

    record = build_track_record(conn)
    assert record["since"] == "2026-12-09"
    assert (record["scored"], record["correct"], record["home_correct"]) == (2, 1, 1)
    assert record["awaiting_result"] == 1
    assert record["leagues"] == [{"league": "eng.1", "scored": 2, "correct": 1}]
    assert [r["event_id"] for r in record["recent"]] == ["2", "1"]  # newest first
    assert record["recent"][0]["pick"] == "away" and record["recent"][0]["result"] == "draw"


def test_track_record_is_empty_before_anything_is_saved(tmp_path):
    conn = init_db(tmp_path / "results.db")
    assert build_track_record(conn)["scored"] == 0
    assert build_track_record(conn)["since"] is None


def test_pick_breaks_ties_like_the_backtest():
    assert pick(0.4, 0.2, 0.4) == "home"
    assert pick(0.3, 0.3, 0.4) == "away"
    assert pick(0.3, 0.4, 0.3) == "draw"


@pytest.mark.asyncio
async def test_track_record_endpoint():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/models/track-record")
    assert res.status_code == 200
    body = res.json()
    assert {
        "since",
        "scored",
        "correct",
        "home_correct",
        "awaiting_result",
        "leagues",
        "recent",
    } <= body.keys()
