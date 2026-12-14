"""Cache headers (shared through Vercel's CDN) and the prediction cache."""

import json
from pathlib import Path

import pytest
import respx
from httpx import ASGITransport, AsyncClient

from app import cache_headers as ch
from app.espn import client as espn_client
from app.main import app
from app.routers import predict
from app.routers.analytics import _analytics_finished_cache, _analytics_live_cache
from tests.conftest import make_live_fixture

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "summary_401879246.json"
EVENT_ID = "401879246"
SUMMARY_URL = f"https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event={EVENT_ID}"


def client():
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


CACHES = (
    _analytics_live_cache,
    _analytics_finished_cache,
    predict._predictions_cache,
    espn_client._summary_cache,
    espn_client._finished_summary_cache,
    espn_client._stale_cache,
)


@pytest.fixture(autouse=True)
async def clear_caches():
    for cache in CACHES:
        cache.clear()
    yield
    for cache in CACHES:
        cache.clear()
    await espn_client.close_http_client()


def test_policy_by_route_and_status():
    assert ch.cache_control_for("/health", 200) == ch.NO_STORE
    assert ch.cache_control_for("/admin/refresh", 200) == ch.NO_STORE
    assert ch.cache_control_for("/predict/prematch", 200) == ch.MODELS
    assert ch.cache_control_for("/models/accuracy", 200) == ch.MODELS
    assert ch.cache_control_for("/models/track-record", 200) == ch.MODELS
    assert ch.cache_control_for("/replay/matches", 200) == ch.REPLAY
    assert ch.cache_control_for("/predict/prematch", 404) == ch.NOT_FOUND
    assert ch.cache_control_for("/matches/1/analytics", 502) == ch.NO_STORE
    assert ch.cache_control_for("/somewhere/else", 200) == ch.NO_STORE


def test_analytics_policy_by_match_state():
    assert ch.analytics_cache_control("in") == ch.ANALYTICS_LIVE
    assert ch.analytics_cache_control("post") == ch.ANALYTICS_FINISHED
    assert ch.analytics_cache_control("pre") == ch.ANALYTICS_PRE


@pytest.mark.asyncio
async def test_prematch_is_shareable_and_opts_into_vercel_caching():
    async with client() as c:
        res = await c.get("/predict/prematch", params={"league": "eng.1", "home_id": "359", "away_id": "363"})
    assert res.status_code == 200
    assert res.headers["cache-control"] == ch.MODELS
    assert res.headers[ch.VERCEL_REWRITE_CACHING] == "1"


@pytest.mark.asyncio
async def test_prematch_unknown_team_is_cached_briefly():
    async with client() as c:
        res = await c.get("/predict/prematch", params={"league": "eng.1", "home": "Nobody FC", "away": "Arsenal"})
    assert res.status_code == 404
    assert res.headers["cache-control"] == ch.NOT_FOUND


@pytest.mark.asyncio
async def test_prematch_is_computed_once_per_fixture(monkeypatch):
    model = predict.get_or_train_model("eng.1")
    calls = []
    real = model.predict_match
    monkeypatch.setattr(model, "predict_match", lambda h, a: calls.append((h, a)) or real(h, a))

    params = {"league": "eng.1", "home_id": "359", "away_id": "363"}
    async with client() as c:
        first = await c.get("/predict/prematch", params=params)
        # Same fixture asked by name: resolves to the same teams, so no new calculation.
        second = await c.get("/predict/prematch", params={"league": "eng.1", "home": "Arsenal", "away": "Chelsea"})
        reversed_ = await c.get("/predict/prematch", params={"league": "eng.1", "home_id": "363", "away_id": "359"})

    assert first.json() == second.json()
    assert reversed_.json()["home_id"] == "363"
    assert calls == [("359", "363"), ("363", "359")]


@pytest.mark.asyncio
async def test_health_and_admin_are_never_cached():
    async with client() as c:
        health = await c.get("/health")
        admin = await c.post("/admin/refresh")
    assert health.headers["cache-control"] == ch.NO_STORE
    assert ch.VERCEL_REWRITE_CACHING not in health.headers
    assert admin.headers["cache-control"] == ch.NO_STORE


@pytest.mark.asyncio
async def test_finished_match_analytics_cached_for_a_day_also_from_memory():
    summary = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    with respx.mock(assert_all_called=False) as mock:
        mock.get(SUMMARY_URL).respond(200, json=summary)
        async with client() as c:
            fresh = await c.get(f"/matches/{EVENT_ID}/analytics")
            from_memory = await c.get(f"/matches/{EVENT_ID}/analytics")
    assert fresh.json()["match"]["status"] == "post"
    assert fresh.headers["cache-control"] == ch.ANALYTICS_FINISHED
    assert from_memory.headers["cache-control"] == ch.ANALYTICS_FINISHED
    assert fresh.headers[ch.VERCEL_REWRITE_CACHING] == "1"


@pytest.mark.asyncio
async def test_live_match_analytics_cached_for_seconds():
    with respx.mock(assert_all_called=False) as mock:
        mock.get(SUMMARY_URL).respond(200, json=make_live_fixture("60'"))
        async with client() as c:
            res = await c.get(f"/matches/{EVENT_ID}/analytics")
    assert res.json()["match"]["status"] == "in"
    assert res.headers["cache-control"] == ch.ANALYTICS_LIVE


@pytest.mark.asyncio
async def test_upstream_failure_is_never_cached():
    with respx.mock(assert_all_called=False) as mock:
        mock.get(SUMMARY_URL).respond(500)
        async with client() as c:
            res = await c.get(f"/matches/{EVENT_ID}/analytics")
    assert res.status_code >= 500
    assert res.headers["cache-control"] == ch.NO_STORE
    assert ch.VERCEL_REWRITE_CACHING not in res.headers
