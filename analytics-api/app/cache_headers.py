"""How long browsers and Vercel's CDN may keep each answer.

The site reaches this API through a Vercel rewrite (/api/analytics/* in
vercel.json), so Vercel's CDN shares one answer among every visitor: a match
watched by thousands is computed here a few times a minute, not thousands of
times. `s-maxage` is for the CDN, `max-age` for the browser.
"""

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

NO_STORE = "no-store"

# Model files change once a week (the Tuesday refresh redeploys the API).
MODELS = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400"
# Replay data never changes once published.
REPLAY = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
# A 400/404 (unknown team or match) can become valid later, so keep it briefly.
NOT_FOUND = "public, max-age=60, s-maxage=300"

# Match analytics, by the match's state: in play, finished, not started.
ANALYTICS_LIVE = "public, max-age=0, s-maxage=15, stale-while-revalidate=15"
ANALYTICS_FINISHED = "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800"
ANALYTICS_PRE = "public, max-age=0, s-maxage=60, stale-while-revalidate=60"

# Vercel caches answers from an external rewrite only when the origin opts in
# (projects created before April 2026; harmless on newer ones).
VERCEL_REWRITE_CACHING = "x-vercel-enable-rewrite-caching"


def analytics_cache_control(match_status: str) -> str:
    if match_status == "in":
        return ANALYTICS_LIVE
    if match_status == "post":
        return ANALYTICS_FINISHED
    return ANALYTICS_PRE


def cache_control_for(path: str, status_code: int) -> str:
    """The Cache-Control for an answer that didn't set its own."""
    if status_code >= 500 or path.startswith("/admin") or path == "/health":
        return NO_STORE
    if status_code in (400, 404):
        return NOT_FOUND
    if status_code >= 300:
        return NO_STORE
    if path.startswith(("/predict/", "/models/")):
        return MODELS
    if path.startswith("/replay/"):
        return REPLAY
    # /matches/{id}/analytics sets its own (it depends on the match's state).
    return NO_STORE


class CacheHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        if request.method not in ("GET", "HEAD"):
            response.headers.setdefault("Cache-Control", NO_STORE)
            return response
        if response.status_code >= 500:
            # Never let an error stick in the CDN, whatever the route set.
            response.headers["Cache-Control"] = NO_STORE
        elif "cache-control" not in response.headers:
            response.headers["Cache-Control"] = cache_control_for(
                request.url.path, response.status_code
            )
        if response.headers["Cache-Control"].startswith("public"):
            response.headers[VERCEL_REWRITE_CACHING] = "1"
        return response
