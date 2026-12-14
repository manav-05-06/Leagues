"""Inputs found by poking the live API: bad ids and league names are refused early."""

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.routers import analytics


async def get(path: str, **params):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return await client.get(path, params=params)


@pytest.mark.asyncio
@pytest.mark.parametrize("league", ["../../etc/passwd", "zzz", "eng.1/../x"])
async def test_unknown_leagues_are_refused(league):
    res = await get("/predict/prematch", league=league, home_id="1", away_id="2")
    assert res.status_code == 404
    res = await get("/models/accuracy", league=league)
    assert res.status_code == 404


@pytest.mark.asyncio
async def test_non_numeric_match_id_never_reaches_espn(monkeypatch):
    async def boom(event_id):
        raise AssertionError("ESPN must not be asked")

    monkeypatch.setattr(analytics, "get_summary", boom)
    res = await get("/matches/abc/analytics")
    assert res.status_code == 404
    res = await get(f"/matches/{'9' * 13}/analytics")
    assert res.status_code == 404


@pytest.mark.asyncio
async def test_espn_400_is_a_404_and_errors_do_not_leak_urls(monkeypatch):
    request = httpx.Request("GET", "https://site.api.espn.com/secret-path")

    async def bad_id(event_id):
        raise httpx.HTTPStatusError(
            "400", request=request, response=httpx.Response(400, request=request)
        )

    monkeypatch.setattr(analytics, "get_summary", bad_id)
    res = await get("/matches/999999999999/analytics")
    assert res.status_code == 404

    async def down(event_id):
        raise httpx.ConnectError("boom https://site.api.espn.com/secret-path", request=request)

    monkeypatch.setattr(analytics, "get_summary", down)
    res = await get("/matches/401882769/analytics")
    assert res.status_code == 502
    assert "espn.com" not in res.text
    assert res.headers["cache-control"] == "no-store"
