from datetime import UTC, datetime, timedelta

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.routers import week


def event(
    event_id: str,
    kickoff: datetime,
    home: tuple[str, str],
    away: tuple[str, str],
    state: str = "pre",
) -> dict:
    return {
        "id": event_id,
        "date": kickoff.strftime("%Y-%m-%dT%H:%MZ"),
        "competitions": [
            {
                "status": {"type": {"state": state}},
                "competitors": [
                    {
                        "homeAway": "home",
                        "team": {
                            "id": home[0],
                            "displayName": home[1],
                            "abbreviation": home[1][:3].upper(),
                            "logo": f"https://a.espncdn.com/i/teamlogos/soccer/500/{home[0]}.png",
                            "color": "e20520",
                            "alternateColor": "ffffff",
                        },
                    },
                    {
                        "homeAway": "away",
                        "team": {
                            "id": away[0],
                            "displayName": away[1],
                            "abbreviation": away[1][:3].upper(),
                            "logo": "",
                        },
                    },
                ],
            }
        ],
    }


@pytest.fixture
def fake_espn(monkeypatch):
    soon = datetime.now(UTC) + timedelta(days=2)
    events = {
        "eng.1": [
            event("900001", soon, ("359", "Arsenal"), ("363", "Chelsea")),
            event(
                "900002", soon - timedelta(days=3), ("359", "Arsenal"), ("363", "Chelsea")
            ),  # already played
            event(
                "900003", soon, ("359", "Arsenal"), ("999999", "Unknown FC")
            ),  # not in the ratings
            event("900004", soon, ("363", "Chelsea"), ("359", "Arsenal"), state="in"),  # under way
        ],
    }

    async def fetch(url: str) -> dict:
        for league, evs in events.items():
            if f"/soccer/{league}/" in url:
                return {"events": evs}
        return {"events": []}

    monkeypatch.setattr(week, "fetch_scoreboard", fetch)
    week._week_cache.clear()
    yield
    week._week_cache.clear()


@pytest.mark.asyncio
async def test_week_lists_upcoming_known_matches_with_reasons(fake_espn):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/predict/week")
    assert res.status_code == 200
    assert "s-maxage=900" in res.headers["cache-control"]
    data = res.json()
    assert [m["event_id"] for m in data["matches"]] == ["900001"]
    m = data["matches"][0]
    assert m["home"]["name"] == "Arsenal" and m["away"]["name"] == "Chelsea"
    assert m["home"]["logo"].endswith("/359.png")
    assert (m["home"]["color"], m["home"]["alt_color"]) == ("e20520", "ffffff")
    assert (m["away"]["color"], m["away"]["alt_color"]) == ("", "")  # ESPN has none
    wp = m["win_probability"]
    assert round(wp["home"] + wp["draw"] + wp["away"], 2) == 1.0
    assert m["pick"] in ("home", "draw", "away")
    assert m["reasoning"]["verdict"]
    assert any("Arsenal's attack is rated" in p for p in m["reasoning"]["points"])
    assert m["saved"] is False


@pytest.mark.asyncio
async def test_week_fails_cleanly_when_espn_is_down(monkeypatch):
    async def down(url: str) -> dict:
        raise RuntimeError("ESPN down")

    monkeypatch.setattr(week, "fetch_scoreboard", down)
    week._week_cache.clear()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/predict/week")
    assert res.status_code == 503
    assert res.headers["cache-control"] == "no-store"


def test_season_start():
    from app.reasoning import season_start

    assert season_start(datetime(2026, 12, 14, tzinfo=UTC)) == datetime(2026, 7, 1, tzinfo=UTC)
    assert season_start(datetime(2027, 3, 1, tzinfo=UTC)) == datetime(2026, 7, 1, tzinfo=UTC)
