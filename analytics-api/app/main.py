import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.cache_headers import CacheHeadersMiddleware
from app.config import settings
from app.espn.client import close_http_client
from app.routers import accuracy, admin, analytics, predict, replay, week


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await close_http_client()


app = FastAPI(
    title="Leagues Match Analytics API",
    description="Live and post-match event analytics, xG calculations, and tactical models for soccer matches.",
    version="0.1.0",
    lifespan=lifespan,
    # The interactive docs are for local development; Render sets RENDER=true.
    docs_url=None if os.getenv("RENDER") else "/docs",
    redoc_url=None if os.getenv("RENDER") else "/redoc",
    openapi_url=None if os.getenv("RENDER") else "/openapi.json",
)

# Added first so it runs inside CORS: it sees each route's own answer.
app.add_middleware(CacheHeadersMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_origin_regex=settings.allowed_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(analytics.router)
app.include_router(predict.router)
app.include_router(week.router)
app.include_router(accuracy.router)
app.include_router(replay.router)
app.include_router(admin.router)


# HEAD is allowed too: uptime monitors (e.g. UptimeRobot free) check with HEAD.
@app.api_route("/health", methods=["GET", "HEAD"])
async def health_check():
    return {"status": "ok"}
