import json
import sqlite3

from fastapi import APIRouter, HTTPException, Query

from app.models.dixon_coles import ARTIFACTS_DIR
from app.reasoning import LEAGUE_LABELS
from app.routers.predict import DB_PATH
from app.track_record import build_track_record

router = APIRouter(prefix="/models", tags=["accuracy"])


@router.get("/accuracy")
async def get_model_accuracy(league: str = Query("all", description="League slug or 'all'")):
    """
    Returns empirical backtest evaluation metrics (RPS, Brier score, calibration).
    """
    if league != "all" and league not in LEAGUE_LABELS:
        raise HTTPException(status_code=404, detail="No accuracy report for this league.")
    if league == "all":
        file_path = ARTIFACTS_DIR / "accuracy_all.json"
    else:
        file_path = ARTIFACTS_DIR / f"accuracy_{league}.json"

    if not file_path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Accuracy report for league '{league}' not found.",
        )

    try:
        content = file_path.read_text(encoding="utf-8")
        return json.loads(content)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to load accuracy report: {exc}",
        ) from exc


@router.get("/track-record")
def get_track_record():
    """
    How the predictions saved before kick-off have done once the results came in.
    Read-only: predictions are saved by the weekly refresh, never by the API.
    """
    if not DB_PATH.exists():
        return build_track_record(sqlite3.connect(":memory:"))
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    try:
        return build_track_record(conn)
    finally:
        conn.close()
