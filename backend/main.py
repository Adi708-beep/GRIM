"""FastAPI entrypoint for GRIM (Global Real-time Index Monitoring)."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
import queue
import threading
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from backend.enso_live import build_enso_regions, get_current_snapshot
from backend.llm_service import (
    chat_with_assistant,
    explain_custom_history,
    get_openrouter_status,
    run_live_forecast_bundle,
)
from backend.ml_service import (
    get_replay_catalog,
    get_verified_benchmarks,
    load_cleaned_dataframe,
    run_historical_replay,
)
from backend.pipeline_runner import (
    get_latest_pipeline_run,
    run_realtime_pipeline,
)
from backend.regions_service import build_regional_impacts_payload
from backend.schemas import (
    AssistantChatRequest,
    HistoryPredictRequest,
    LiveForecastRequest,
    PipelineRunRequest,
    ReplayRequest,
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"

app = FastAPI(
    title="GRIM — Global Real-time Index Monitoring API",
    version="1.0.0",
    description=(
        "FastAPI service wrapping the Ridge 1-month ENSO ML pipeline, "
        "real-time NOAA telemetry, SST contour grid, and OpenRouter tool-calling agent."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    """Liveness and OpenRouter readiness check."""
    openrouter = get_openrouter_status()
    return {
        "ok": True,
        "service": "GRIM ENSO Intelligence API",
        "openrouter": openrouter,
    }


@app.get("/api/openrouter/status")
def openrouter_status() -> dict[str, Any]:
    """Check current .env OpenRouter configuration and /auth/key connectivity."""
    return get_openrouter_status()


@app.get("/api/dashboard")
def dashboard_bootstrap(live: bool = False) -> dict[str, Any]:
    """
    Bootstrap dashboard telemetry:
      - live=False (default fast boot) uses local_fallback + benchmarks + SST grid
      - live=True runs fresh live NOAA fetch + advisory status
    """
    snapshot = get_current_snapshot(include_web=live)
    if not snapshot.get("ok"):
        raise HTTPException(status_code=503, detail=snapshot)

    from backend.ml_service import predict_with_features
    import realtime_enso_llm as r

    cfg = r._get_openrouter_config()
    inference = predict_with_features(snapshot["history_13"])
    obs = snapshot["pacific_observations"]
    regions = build_enso_regions(
        latest_oni=float(obs["latest_oni_c"]),
        latest_roni=float(obs["latest_roni_c"]),
        latest_soi=float(obs["latest_soi_3m"]),
        pred_oni=float(inference["prediction"]["predicted_oni_next_month"]),
        pred_phase=str(inference["prediction"]["predicted_phase"]),
        sst_grid=snapshot["sst_grid"],
    )
    return {
        **snapshot,
        "mode": "live_snapshot" if live else "initial_local_snapshot",
        "prediction": inference["prediction"],
        "engineered_features": inference["engineered_features"],
        "regions": regions,
        "benchmarks": get_verified_benchmarks(),
        "replay_catalog": get_replay_catalog(),
        "openrouter": {
            "configured": r._has_valid_api_key(cfg["api_key"]),
            "model": cfg["model"],
        },
    }


@app.get("/api/status")
def current_status(live: bool = True) -> dict[str, Any]:
    """Return current live/fallback Earth ENSO status, timestamps, and observations."""
    snapshot = get_current_snapshot(include_web=live)
    if not snapshot.get("ok"):
        raise HTTPException(status_code=503, detail=snapshot)
    return snapshot


@app.get("/api/sst-grid")
def sst_grid(live: bool = False) -> dict[str, Any]:
    """Return current spatial ocean SST anomaly grid and monitoring markers."""
    snapshot = get_current_snapshot(include_web=live)
    if not snapshot.get("ok"):
        raise HTTPException(status_code=503, detail=snapshot)
    return snapshot["sst_grid"]


@app.get("/api/regions")
def regions_metadata(live: bool = False) -> dict[str, Any]:
    """Return telemetry and El Nino effect profiles for the 8 global regions."""
    from backend.ml_service import predict_with_features

    snapshot = get_current_snapshot(include_web=live)
    if not snapshot.get("ok"):
        raise HTTPException(status_code=503, detail=snapshot)
    obs = snapshot["pacific_observations"]
    inference = predict_with_features(snapshot["history_13"])
    regions = build_enso_regions(
        latest_oni=float(obs["latest_oni_c"]),
        latest_roni=float(obs["latest_roni_c"]),
        latest_soi=float(obs["latest_soi_3m"]),
        pred_oni=float(inference["prediction"]["predicted_oni_next_month"]),
        pred_phase=str(inference["prediction"]["predicted_phase"]),
        sst_grid=snapshot["sst_grid"],
    )
    return {
        "ok": True,
        "latest_month": snapshot["latest_month"],
        "data_source": snapshot["data_source"],
        "regions": regions,
    }


@app.get("/api/regions/impacts")
def regions_impacts(phase: str | None = None, oni: float | None = None) -> dict[str, Any]:
    """Return Page 3 Global Impact Atlas profiles coupled dynamically to live ENSO state."""
    try:
        return build_regional_impacts_payload(override_oni=oni, override_phase=phase)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/forecast/live")
def forecast_live(req: LiveForecastRequest) -> dict[str, Any]:
    """
    Always execute a fresh real-time NOAA + Pacific advisory + Ridge ML + OpenRouter
    LLM report on demand (never cached).
    """
    res = run_live_forecast_bundle(query=req.query, use_llm=req.use_llm)
    if not res.get("ok"):
        raise HTTPException(status_code=503, detail=res)
    res["benchmarks"] = get_verified_benchmarks()
    return res


@app.post("/api/forecast/history")
def forecast_custom_history(req: HistoryPredictRequest) -> dict[str, Any]:
    """Predict next-month ONI from user-supplied >=13 consecutive monthly rows."""
    try:
        rows = [item.model_dump() for item in req.history]
        return explain_custom_history(
            history_rows=rows,
            question=req.question,
            use_llm=req.use_llm,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/replay/options")
def replay_options() -> dict[str, Any]:
    """Return available historical replay presets and origin dates."""
    return get_replay_catalog()


@app.post("/api/forecast/replay")
def forecast_replay(req: ReplayRequest) -> dict[str, Any]:
    """Run walk-forward historical replay on a chosen origin date."""
    try:
        return run_historical_replay(req.origin_date)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/assistant/chat")
@app.post("/api/assistant")
def assistant_chat(req: AssistantChatRequest) -> dict[str, Any]:
    """Interactive GenAI climate-ML Q&A with OpenRouter tool calling or evidence fallback."""
    return chat_with_assistant(
        question=req.question,
        use_live_tools=req.use_live_tools,
        context=req.context,
    )


@app.get("/api/metrics")
def metrics_summary() -> dict[str, Any]:
    """Return verified validation, test, phase, month, and strength benchmarks."""
    return get_verified_benchmarks()


@app.get("/api/history")
def history_series(months: int = 60) -> dict[str, Any]:
    """Return recent cleaned monthly ONI/RONI/SOI history from data/enso_cleaned.csv."""
    df = load_cleaned_dataframe()[
        ["date", "year", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    ].copy()
    df["date"] = df["date"].dt.strftime("%Y-%m-%d")
    if months > 0:
        df = df.tail(months)
    return {"ok": True, "count": len(df), "history": df.to_dict(orient="records")}


@app.get("/api/pipeline/latest")
def pipeline_latest() -> dict[str, Any]:
    """Return the last recorded real pipeline run from reports/pipeline_last_run.json."""
    return get_latest_pipeline_run()


@app.post("/api/pipeline/run")
def pipeline_run(req: PipelineRunRequest) -> dict[str, Any]:
    """Execute the full sequential real-time ENSO pipeline and return all stage traces."""
    try:
        return run_realtime_pipeline(query=req.query, use_llm=req.use_llm)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/pipeline/stream")
async def pipeline_stream(
    use_llm: bool = True,
    query: str = (
        "Capture the current date and live Pacific/global El Nino status, predict "
        "next month's ONI and phase, and explain India monsoon implications and caveats."
    ),
):
    """Stream real-time Server-Sent Events (stage_start, stage_complete, pipeline_complete)."""
    ev_queue: queue.Queue[tuple[str, Any]] = queue.Queue()

    def _on_event(name: str, data: dict[str, Any]) -> None:
        ev_queue.put((name, data))

    def _worker() -> None:
        try:
            run_realtime_pipeline(query=query, use_llm=use_llm, on_event=_on_event)
        except Exception as exc:
            ev_queue.put(("pipeline_error", {"error": str(exc)}))
        finally:
            ev_queue.put(("__done__", None))

    threading.Thread(target=_worker, daemon=True).start()

    async def event_generator():
        while True:
            try:
                ev_name, payload = ev_queue.get_nowait()
            except queue.Empty:
                await asyncio.sleep(0.05)
                continue

            if ev_name == "__done__":
                break
            yield f"event: {ev_name}\ndata: {json.dumps(payload, default=str)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
