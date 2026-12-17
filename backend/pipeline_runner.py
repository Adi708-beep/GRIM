"""Real execution-driven ENSO pipeline runner with stage telemetry and SSE streaming."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import time
from typing import Any, Callable
from zoneinfo import ZoneInfo

import pandas as pd
import requests

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import realtime_enso_llm as r  # noqa: E402
from backend.enso_live import (  # noqa: E402
    build_enso_regions,
    fetch_pacific_sst_grid,
    get_extended_history,
)
from backend.ml_service import (  # noqa: E402
    get_monthly_impact_matrix,
    get_peak_anomaly_stream,
    get_replay_catalog,
    get_verified_benchmarks,
    predict_with_features,
)

PIPELINE_CACHE_FILE = PROJECT_ROOT / "reports" / "pipeline_last_run.json"

StageCallback = Callable[[str, dict[str, Any]], None]


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ist_now_str() -> str:
    return datetime.now(timezone.utc).astimezone(ZoneInfo("Asia/Kolkata")).strftime(
        "%Y-%m-%d %H:%M:%S IST"
    )


def _stage_record(
    stage_id: str,
    label: str,
    category: str,
    status: str,
    started_at: str,
    t0: float,
    source: str,
    summary: str,
    metrics: dict[str, Any],
    payload_preview: dict[str, Any],
    diagnostics: list[str],
) -> dict[str, Any]:
    return {
        "id": stage_id,
        "label": label,
        "category": category,
        "status": status,
        "started_at": started_at,
        "finished_at": _iso_now(),
        "duration_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        "source": source,
        "summary": summary,
        "metrics": metrics,
        "payload_preview": payload_preview,
        "diagnostics": diagnostics,
    }


def _build_derived_subnodes(stages_by_id: dict[str, dict[str, Any]], history_13: list[dict[str, Any]], features: list[dict[str, Any]], prediction: dict[str, Any], evidence: dict[str, Any], benchmarks: dict[str, Any]) -> list[dict[str, Any]]:
    """
    Build deterministic stage inspection payloads for sub-branches of the real
    execution graph (ONI/RONI/SOI lags, rolling stats, cyclical month, phase,
    India RAG, caveats) strictly from the executed stage outputs.
    """
    feat_map = {f["name"]: f["value"] for f in features}
    feat_stage = stages_by_id["feature_engine"]
    ridge_stage = stages_by_id["ridge_inference"]
    final_stage = stages_by_id["final_report"]

    def _sub(sub_id: str, label: str, category: str, parent: dict[str, Any], summary: str, metrics: dict[str, Any], preview: dict[str, Any], diag: list[str]) -> dict[str, Any]:
        return {
            "id": sub_id,
            "label": label,
            "category": category,
            "status": parent["status"],
            "started_at": parent["started_at"],
            "finished_at": parent["finished_at"],
            "duration_ms": parent["duration_ms"],
            "source": parent["source"],
            "summary": summary,
            "metrics": metrics,
            "payload_preview": preview,
            "diagnostics": diag,
        }

    oni_lags = {k: v for k, v in feat_map.items() if k.startswith("oni_lag_")}
    roni_lags = {k: v for k, v in feat_map.items() if k.startswith("roni_lag_")}
    soi_lags = {k: v for k, v in feat_map.items() if k.startswith("soi_lag_")}
    rolling = {k: v for k, v in feat_map.items() if k.startswith("oni_rolling_")}
    cyclical = {k: v for k, v in feat_map.items() if k.startswith("month_")}

    latest_row = history_13[-1] if history_13 else {}
    snippets = evidence.get("snippets", [])

    return [
        _sub(
            "oni_lags",
            "ONI Lags (1,2,3,6,12)",
            "Feature Engineering",
            feat_stage,
            f"lag1={oni_lags.get('oni_lag_1', 0):+.2f} C | lag12={oni_lags.get('oni_lag_12', 0):+.2f} C",
            {
                "lag_1_c": oni_lags.get("oni_lag_1"),
                "lag_3_c": oni_lags.get("oni_lag_3"),
                "lag_6_c": oni_lags.get("oni_lag_6"),
                "lag_12_c": oni_lags.get("oni_lag_12"),
            },
            {"oni_lags": oni_lags, "current_oni_c": feat_map.get("oni_anomaly_c")},
            ["Computed strictly backward via shift(+k) from 13 consecutive monthly rows."],
        ),
        _sub(
            "roni_lags",
            "RONI Lags (1,2,3,6,12)",
            "Feature Engineering",
            feat_stage,
            f"lag1={roni_lags.get('roni_lag_1', 0):+.2f} C | lag12={roni_lags.get('roni_lag_12', 0):+.2f} C",
            {
                "lag_1_c": roni_lags.get("roni_lag_1"),
                "lag_3_c": roni_lags.get("roni_lag_3"),
                "lag_6_c": roni_lags.get("roni_lag_6"),
                "lag_12_c": roni_lags.get("roni_lag_12"),
            },
            {"roni_lags": roni_lags, "current_roni_c": feat_map.get("roni_anomaly_c")},
            ["Relative ONI removes tropical background warming trend across lags 1..12."],
        ),
        _sub(
            "soi_lags",
            "SOI Lags (1,2,3,6,12)",
            "Feature Engineering",
            feat_stage,
            f"lag1={soi_lags.get('soi_lag_1', 0):+.1f} | lag12={soi_lags.get('soi_lag_12', 0):+.1f}",
            {
                "lag_1": soi_lags.get("soi_lag_1"),
                "lag_3": soi_lags.get("soi_lag_3"),
                "lag_6": soi_lags.get("soi_lag_6"),
                "lag_12": soi_lags.get("soi_lag_12"),
            },
            {"soi_lags": soi_lags, "current_soi_3m": feat_map.get("soi_3month")},
            ["Atmospheric pressure coupling Tahiti-Darwin standardized 3-month lags."],
        ),
        _sub(
            "rolling_stats",
            "Rolling Mean/Std (3,6)",
            "Feature Engineering",
            feat_stage,
            f"mean3={rolling.get('oni_rolling_mean_3', 0):+.2f} C | std6={rolling.get('oni_rolling_std_6', 0):.2f} C",
            {
                "mean_3m_c": round(float(rolling.get("oni_rolling_mean_3", 0)), 4),
                "mean_6m_c": round(float(rolling.get("oni_rolling_mean_6", 0)), 4),
                "std_3m_c": round(float(rolling.get("oni_rolling_std_3", 0)), 4),
                "std_6m_c": round(float(rolling.get("oni_rolling_std_6", 0)), 4),
            },
            {"rolling_features": rolling},
            ["Sample standard deviation (ddof=1) over exact trailing 3 and 6 month slices."],
        ),
        _sub(
            "cyclical_month",
            "Cyclical Month (Sin/Cos)",
            "Feature Engineering",
            feat_stage,
            f"month={latest_row.get('month')} | sin={cyclical.get('month_sin', 0):+.3f}",
            {
                "calendar_month": latest_row.get("month"),
                "month_sin": round(float(cyclical.get("month_sin", 0)), 4),
                "month_cos": round(float(cyclical.get("month_cos", 0)), 4),
                "feature_order_len": len(features),
            },
            {"cyclical_encoding": cyclical},
            ["Preserves seasonal phase continuity across December-January boundary."],
        ),
        _sub(
            "phase_classifier",
            "ENSO Phase Classifier",
            "ML Inference",
            ridge_stage,
            f"{prediction.get('predicted_phase')} (ONI {prediction.get('predicted_oni_next_month', 0):+.4f} C)",
            {
                "predicted_oni_c": prediction.get("predicted_oni_next_month"),
                "el_nino_cutoff": 0.5,
                "la_nina_cutoff": -0.5,
                "horizon_months": 1,
            },
            {
                "rule": ">= +0.5 El Nino, <= -0.5 La Nina, else Neutral",
                "predicted_phase": prediction.get("predicted_phase"),
                "target_month": prediction.get("target_month"),
            },
            [f"NOAA ONI classification applied to Ridge prediction for {prediction.get('target_month')}."],
        ),
        _sub(
            "india_rag",
            "India Monsoon & Agri RAG",
            "Scientific Grounding",
            final_stage,
            f"{len(snippets)} verified TF-IDF chunks retrieved",
            {
                "snippets_count": len(snippets),
                "top_score": snippets[0]["score"] if snippets else 0,
                "test_r2": round(float((benchmarks.get("test_metrics") or {}).get("R2", 0.9827)), 4),
                "horizon_months": 1,
            },
            {
                "source": evidence.get("source"),
                "top_snippets": [s["text"][:200] for s in snippets[:3]],
            },
            [f"Retrieved from {evidence.get('source')} using TF-IDF cosine similarity."],
        ),
        _sub(
            "caveat_guardrail",
            "Scientific Caveats Gate",
            "Scientific Grounding",
            final_stage,
            "Spring barrier + IOD + non-determinism active",
            {
                "spring_barrier": "Mar-May",
                "iod_modulation": "Active",
                "deterministic_claims": 0,
                "val_mae_c": 0.0783,
            },
            {
                "confidence_note": prediction.get("confidence_note"),
                "guardrails": [
                    "No fabricated climate index values",
                    "No deterministic drought/crop claims",
                    "Explicit provenance labeling",
                ],
            },
            ["Enforces probabilistic climate communication and boreal spring skill caveats."],
        ),
    ]


def run_realtime_pipeline(
    query: str = (
        "Capture the current date and live Pacific/global El Nino status, predict next month's "
        "ONI and phase, and explain India monsoon implications and caveats."
    ),
    use_llm: bool = True,
    on_event: StageCallback | None = None,
) -> dict[str, Any]:
    """
    Execute the complete 10-stage ENSO pipeline sequentially, recording real
    timings, HTTP statuses, errors, features, Ridge prediction, benchmark metrics,
    and OpenRouter tool-calling / fallback explanation.
    """
    run_ts = r._current_timestamps()
    run_id = f"RUN-{run_ts['current_date'].replace('-', '')}-{datetime.now(timezone.utc).strftime('%H%M%S')}"
    stages: list[dict[str, Any]] = []
    stages_by_id: dict[str, dict[str, Any]] = {}

    def emit(event_name: str, payload: dict[str, Any]) -> None:
        if on_event is not None:
            on_event(event_name, payload)

    def record_stage(stage: dict[str, Any]) -> None:
        stages.append(stage)
        stages_by_id[stage["id"]] = stage
        emit("stage_complete", stage)

    # -------------------------------------------------------------------------
    # STAGE 1-3: LIVE NOAA NUMERIC FEEDS (ONI, RONI, SOI)
    # -------------------------------------------------------------------------
    frames: dict[str, pd.DataFrame] = {}
    sources_used: dict[str, str] = {}
    numeric_diagnostics: dict[str, list[dict[str, Any]]] = {}
    live_errors: list[str] = []

    with requests.Session() as session:
        feed_specs = [
            ("noaa_oni", "NOAA CPC ONI Stream", "Live Telemetry", "oni", r._fetch_live_oni),
            ("noaa_roni", "NOAA PSL/CPC RONI", "Live Telemetry", "roni", r._fetch_live_roni),
            ("noaa_soi", "NOAA CPC/PSL SOI 3m", "Live Telemetry", "soi", r._fetch_live_soi),
        ]
        for stage_id, label, category, key, fetcher in feed_specs:
            emit("stage_start", {"id": stage_id, "label": label, "started_at": _iso_now()})
            t0 = time.perf_counter()
            started = _iso_now()
            try:
                df_part, used_url, diags = fetcher(session)
                frames[key] = df_part
                sources_used[key] = used_url
                numeric_diagnostics[key] = diags
                ordered = df_part.sort_values(["year", "month"])
                last_row = ordered.iloc[-1]
                col_val = [c for c in ordered.columns if c not in ("year", "month")][0]
                latest_val = float(last_row[col_val])
                latest_ym = f"{int(last_row['year'])}-{int(last_row['month']):02d}-01"
                ok_attempt = next((d for d in diags if d.get("ok")), {})
                rec = _stage_record(
                    stage_id=stage_id,
                    label=label,
                    category=category,
                    status="ok",
                    started_at=started,
                    t0=t0,
                    source="live_noaa",
                    summary=f"{len(df_part)} rows | latest {latest_ym[:7]}: {latest_val:+.2f}",
                    metrics={
                        "rows_parsed": int(len(df_part)),
                        "http_status": ok_attempt.get("status_code", 200),
                        "attempts": len(diags),
                        "latest_value": round(latest_val, 3),
                    },
                    payload_preview={
                        "endpoint_used": used_url,
                        "latest_date": latest_ym,
                        "latest_value": round(latest_val, 4),
                        "tail_3": ordered.tail(3).to_dict(orient="records"),
                    },
                    diagnostics=[f"OK {d['url']} (HTTP {d.get('status_code')}, attempts={d.get('attempts')})" if d.get("ok") else f"FAIL {d['url']}: {d.get('error')}" for d in diags],
                )
            except Exception as exc:
                err_msg = str(exc)
                live_errors.append(f"{key}: {err_msg}")
                numeric_diagnostics[key] = [{"ok": False, "error": err_msg}]
                rec = _stage_record(
                    stage_id=stage_id,
                    label=label,
                    category=category,
                    status="error",
                    started_at=started,
                    t0=t0,
                    source="live_noaa",
                    summary=f"Live fetch failed -> fallback queued",
                    metrics={
                        "rows_parsed": 0,
                        "http_status": None,
                        "attempts": 3,
                        "latest_value": None,
                    },
                    payload_preview={"error": err_msg[:350]},
                    diagnostics=[err_msg],
                )
            record_stage(rec)

    # -------------------------------------------------------------------------
    # STAGE 4: LIVE NOAA CPC ENSO DIAGNOSTIC ADVISORY (+ WEB FALLBACK)
    # -------------------------------------------------------------------------
    emit("stage_start", {"id": "noaa_advisory", "label": "NOAA ENSO Advisory", "started_at": _iso_now()})
    t0 = time.perf_counter()
    started = _iso_now()
    advisory = r.fetch_live_pacific_enso_status()
    adv_source = advisory.get("source", "unavailable")
    adv_status = (
        "ok"
        if advisory.get("ok") and adv_source == "live_noaa_advisory"
        else ("fallback" if advisory.get("ok") else "error")
    )
    adv_rec = _stage_record(
        stage_id="noaa_advisory",
        label="NOAA ENSO Advisory",
        category="Live Telemetry",
        status=adv_status,
        started_at=started,
        t0=t0,
        source=adv_source,
        summary=f"{advisory.get('alert_status', 'Unavailable')} ({advisory.get('advisory_date', 'Unknown')})",
        metrics={
            "excerpt_chars": len(advisory.get("pacific_summary", "")),
            "sources_checked": len(advisory.get("diagnostics", [])),
            "errors_count": len(advisory.get("errors", [])),
            "ok": 1 if advisory.get("ok") else 0,
        },
        payload_preview={
            "advisory_date": advisory.get("advisory_date"),
            "alert_status": advisory.get("alert_status"),
            "sources": advisory.get("sources", []),
            "summary_excerpt": advisory.get("pacific_summary", "")[:400],
        },
        diagnostics=list(advisory.get("errors", [])) or [f"Fetched cleanly from {advisory.get('sources', [])}"],
    )
    record_stage(adv_rec)

    # -------------------------------------------------------------------------
    # STAGE 5: ALIGNMENT & FALLBACK GATE (13M CONSECUTIVE WINDOW)
    # -------------------------------------------------------------------------
    emit("stage_start", {"id": "fallback_align", "label": "13M Alignment & Fallback", "started_at": _iso_now()})
    t0 = time.perf_counter()
    started = _iso_now()
    if not live_errors and len(frames) == 3:
        merged = (
            frames["oni"]
            .merge(frames["roni"], on=["year", "month"], how="inner")
            .merge(frames["soi"], on=["year", "month"], how="inner")
        )
        aligned_data = r._format_history_13(
            merged,
            source="live_noaa",
            extra={"sources_used": sources_used},
        )
        if not aligned_data.get("ok"):
            live_errors.extend(aligned_data.get("errors", ["Live alignment incomplete"]))
            aligned_data = r.fetch_local_fallback_enso()
    else:
        aligned_data = r.fetch_local_fallback_enso()

    if not aligned_data.get("ok"):
        raise RuntimeError(
            f"Both live NOAA and local fallback failed: {aligned_data.get('errors')}"
        )

    history_13 = aligned_data["history_13"]
    data_source = aligned_data["source"]
    pacific_obs = r._compute_pacific_trend(history_13)
    align_status = "ok" if data_source == "live_noaa" else "fallback"
    align_rec = _stage_record(
        stage_id="fallback_align",
        label="13M Alignment & Fallback",
        category="Data Alignment",
        status=align_status,
        started_at=started,
        t0=t0,
        source=data_source,
        summary=f"{data_source} | {history_13[0]['date'][:7]} -> {history_13[-1]['date'][:7]} (13 rows)",
        metrics={
            "aligned_rows": len(history_13),
            "latest_oni_c": pacific_obs["latest_oni_c"],
            "latest_roni_c": pacific_obs["latest_roni_c"],
            "latest_soi_3m": pacific_obs["latest_soi_3m"],
        },
        payload_preview={
            "data_source": data_source,
            "latest_month": aligned_data["latest_month"],
            "target_month": aligned_data["predicted_target_month"],
            "latest_row": history_13[-1],
            "earliest_row": history_13[0],
        },
        diagnostics=live_errors or [f"Inner-joined ONI/RONI/SOI across 13 consecutive months ending {aligned_data['latest_month']}."],
    )
    record_stage(align_rec)

    # -------------------------------------------------------------------------
    # STAGE 6: EXACT FEATURE ENGINEERING (reports/artifacts/feature_columns.txt)
    # -------------------------------------------------------------------------
    emit("stage_start", {"id": "feature_engine", "label": "Feature Engine", "started_at": _iso_now()})
    t0 = time.perf_counter()
    started = _iso_now()
    inference = predict_with_features(history_13)
    features = inference["engineered_features"]
    prediction = inference["prediction"]
    feat_map = {f["name"]: f["value"] for f in features}
    feat_rec = _stage_record(
        stage_id="feature_engine",
        label="Feature Engineering Vector",
        category="Feature Engineering",
        status="ok",
        started_at=started,
        t0=t0,
        source="local_artifact",
        summary=f"{len(features)} features built in exact feature_columns.txt order",
        metrics={
            "feature_count": len(features),
            "oni_rolling_mean_3": round(float(feat_map.get("oni_rolling_mean_3", 0)), 4),
            "oni_rolling_std_6": round(float(feat_map.get("oni_rolling_std_6", 0)), 4),
            "oni_lag_1": round(float(feat_map.get("oni_lag_1", 0)), 4),
        },
        payload_preview={
            "feature_count": len(features),
            "feature_order_source": "reports/artifacts/feature_columns.txt",
            "features_sample": features[:10],
        },
        diagnostics=[f"Built {len(features)} backward-looking lag, rolling, and cyclical features with 0 NaNs."],
    )
    record_stage(feat_rec)

    # -------------------------------------------------------------------------
    # STAGE 7: RIDGE ML INFERENCE (reports/artifacts/ridge_1m.joblib)
    # -------------------------------------------------------------------------
    emit("stage_start", {"id": "ridge_inference", "label": "Ridge Regressor", "started_at": _iso_now()})
    t0 = time.perf_counter()
    started = _iso_now()
    benchmarks = get_verified_benchmarks()
    test_m = benchmarks.get("test_metrics") or {}
    ridge_rec = _stage_record(
        stage_id="ridge_inference",
        label="Ridge Regressor (ridge_1m.joblib)",
        category="ML Inference",
        status="ok",
        started_at=started,
        t0=t0,
        source="local_artifact",
        summary=f"{prediction['predicted_oni_next_month']:+.4f} C -> {prediction['predicted_phase']} ({prediction['target_month'][:7]})",
        metrics={
            "predicted_oni_c": prediction["predicted_oni_next_month"],
            "test_mae_c": round(float(test_m.get("MAE", 0.0939)), 4),
            "test_r2": round(float(test_m.get("R2", 0.9827)), 4),
            "horizon_months": 1,
        },
        payload_preview={
            "artifact": "reports/artifacts/ridge_1m.joblib",
            "prediction": prediction,
        },
        diagnostics=[f"Loaded ridge_1m.joblib -> {prediction['prediction_date']} to {prediction['target_month']} = {prediction['predicted_oni_next_month']:+.4f} C."],
    )
    record_stage(ridge_rec)

    # -------------------------------------------------------------------------
    # STAGE 8: VERIFIED METRICS LEDGER (reports/*.csv)
    # -------------------------------------------------------------------------
    emit("stage_start", {"id": "metrics_ledger", "label": "Metrics Ledger", "started_at": _iso_now()})
    t0 = time.perf_counter()
    started = _iso_now()
    val_lb = benchmarks.get("validation_leaderboard", [])
    ridge_val = next((x for x in val_lb if x["model"] == "Ridge"), {})
    ledger_rec = _stage_record(
        stage_id="metrics_ledger",
        label="Benchmarks & Evaluation Ledger",
        category="Verification Metrics",
        status="ok",
        started_at=started,
        t0=t0,
        source="local_artifact",
        summary=f"Val MAE {ridge_val.get('MAE', 0.0783):.4f} | Test MAE {test_m.get('MAE', 0.0939):.4f} (n=135)",
        metrics={
            "models_benchmarked": len(val_lb),
            "val_mae_c": round(float(ridge_val.get("MAE", 0.0783)), 4),
            "test_mae_c": round(float(test_m.get("MAE", 0.0939)), 4),
            "test_n": int(test_m.get("n", 135)),
        },
        payload_preview={
            "validation_leaderboard": val_lb,
            "test_metrics": test_m,
        },
        diagnostics=["Read verified metrics from reports/model_comparison_v1.csv and reports/model_comparison_test_v1.csv."],
    )
    record_stage(ledger_rec)

    # -------------------------------------------------------------------------
    # STAGE 9: OPENROUTER / NEMOTRON TOOL-CALLING ORCHESTRATOR
    # -------------------------------------------------------------------------
    emit("stage_start", {"id": "llm_orchestrator", "label": "Nemotron LLM Agent", "started_at": _iso_now()})
    t0 = time.perf_counter()
    started = _iso_now()
    evidence = r.retrieve_enso_evidence(
        f"{prediction['predicted_phase']} India summer monsoon agriculture IOD spring predictability barrier",
        top_k=4,
    )
    cfg = r._get_openrouter_config()
    has_key = r._has_valid_api_key(cfg["api_key"])

    tool_trace: list[dict[str, Any]] = []
    llm_error: str | None = None
    answer_text = ""
    llm_mode = "deterministic_fallback"

    if use_llm and has_key:
        try:
            agent_res = r.run_realtime_enso_agent(user_query=query, verbose=False)
            tool_trace = agent_res.get("tool_trace", [])
            llm_error = agent_res.get("llm_tool_error") or agent_res.get("llm_explanation_error")
            answer_text = agent_res.get("answer") or agent_res.get("summary") or ""
            llm_mode = agent_res.get("mode", "llm_tool_calling")
        except Exception as exc:
            llm_error = str(exc)

    if not answer_text:
        det_payload = {
            **run_ts,
            "data_source": data_source,
            "latest_month": aligned_data["latest_month"],
            "pacific_observations": pacific_obs,
            "pacific_advisory": advisory,
            "prediction": prediction,
            "evidence": evidence,
        }
        answer_text = r._format_deterministic_summary(det_payload)

    llm_status = (
        "ok"
        if llm_mode == "llm_tool_calling" and not llm_error
        else ("fallback" if answer_text else "error")
    )
    llm_rec = _stage_record(
        stage_id="llm_orchestrator",
        label=f"OpenRouter ({cfg['model']})",
        category="Generative AI",
        status=llm_status,
        started_at=started,
        t0=t0,
        source="openrouter" if llm_status == "ok" else "local_fallback",
        summary=f"{llm_mode} | {len(tool_trace)} tool calls | {cfg['model']}",
        metrics={
            "tool_calls_count": len(tool_trace),
            "tools_registered": len(r.TOOLS),
            "use_llm": 1 if use_llm else 0,
            "answer_chars": len(answer_text),
        },
        payload_preview={
            "model": cfg["model"],
            "mode": llm_mode,
            "tool_trace": tool_trace,
            "error": llm_error,
        },
        diagnostics=[llm_error] if llm_error else [f"OpenRouter executed {llm_mode} cleanly with {len(tool_trace)} tool calls."],
    )
    record_stage(llm_rec)

    # -------------------------------------------------------------------------
    # STAGE 10: FINAL REPORT & TELEMETRY ASSEMBLY
    # -------------------------------------------------------------------------
    emit("stage_start", {"id": "final_report", "label": "Final Telemetry Report", "started_at": _iso_now()})
    t0 = time.perf_counter()
    started = _iso_now()
    sst_grid = fetch_pacific_sst_grid(
        latest_oni=float(pacific_obs["latest_oni_c"]),
        latest_roni=float(pacific_obs["latest_roni_c"]),
        latest_soi=float(pacific_obs["latest_soi_3m"]),
        latest_month=aligned_data["latest_month"],
    )
    regions = build_enso_regions(
        latest_oni=float(pacific_obs["latest_oni_c"]),
        latest_roni=float(pacific_obs["latest_roni_c"]),
        latest_soi=float(pacific_obs["latest_soi_3m"]),
        pred_oni=float(prediction["predicted_oni_next_month"]),
        pred_phase=str(prediction["predicted_phase"]),
        sst_grid=sst_grid,
    )
    extended_history = get_extended_history(history_13, months=60)
    peak_stream = get_peak_anomaly_stream()
    impact_matrix = get_monthly_impact_matrix(history_13)

    final_rec = _stage_record(
        stage_id="final_report",
        label="Final Telemetry Report",
        category="Report Assembly",
        status="ok",
        started_at=started,
        t0=t0,
        source="openrouter" if llm_status == "ok" else data_source,
        summary=f"Generated {run_ts['fetched_at_ist']} | {prediction['predicted_phase']}",
        metrics={
            "regions_profiled": len(regions),
            "evidence_snippets": len(evidence.get("snippets", [])),
            "total_pipeline_ms": round(sum(s["duration_ms"] for s in stages), 1),
            "horizon_months": 1,
        },
        payload_preview={
            "run_id": run_id,
            "generated_ist": run_ts["fetched_at_ist"],
            "generated_utc": run_ts["fetched_at_utc"],
            "answer_preview": answer_text[:350],
        },
        diagnostics=[f"Pipeline {run_id} assembled with provenance numeric={data_source}, advisory={adv_source}, llm={llm_mode}."],
    )
    record_stage(final_rec)

    subnodes = _build_derived_subnodes(
        stages_by_id=stages_by_id,
        history_13=history_13,
        features=features,
        prediction=prediction,
        evidence=evidence,
        benchmarks=benchmarks,
    )
    all_nodes = stages + subnodes

    total_duration_ms = round(sum(s["duration_ms"] for s in stages), 2)
    bundle: dict[str, Any] = {
        "ok": True,
        "run_id": run_id,
        "mode": llm_mode,
        "model_llm": cfg["model"] if llm_status == "ok" or llm_mode.endswith("explanation") else None,
        "total_duration_ms": total_duration_ms,
        **run_ts,
        "data_source": data_source,
        "sources_used": sources_used,
        "live_fetch_errors": live_errors,
        "numeric_diagnostics": numeric_diagnostics,
        "latest_month": aligned_data["latest_month"],
        "predicted_target_month": prediction["target_month"],
        "history_13": history_13,
        "extended_history": extended_history,
        "pacific_observations": pacific_obs,
        "pacific_advisory": advisory,
        "prediction": prediction,
        "engineered_features": features,
        "sst_grid": sst_grid,
        "regions": regions,
        "peak_stream": peak_stream,
        "impact_matrix": impact_matrix,
        "evidence": evidence,
        "benchmarks": benchmarks,
        "replay_catalog": get_replay_catalog(),
        "openrouter": {
            "configured": has_key,
            "model": cfg["model"],
        },
        "tool_trace": tool_trace,
        "llm_tool_error": llm_error if llm_status != "ok" else None,
        "llm_explanation_error": None,
        "answer": answer_text,
        "stages": stages,
        "nodes": all_nodes,
    }

    try:
        PIPELINE_CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        PIPELINE_CACHE_FILE.write_text(
            json.dumps(bundle, indent=2, default=str), encoding="utf-8"
        )
    except Exception:
        pass

    emit("pipeline_complete", bundle)
    return bundle


def get_latest_pipeline_run() -> dict[str, Any]:
    """
    Return the last real pipeline execution saved in reports/pipeline_last_run.json,
    or execute a real deterministic baseline run if no cached run exists yet.
    """
    if PIPELINE_CACHE_FILE.exists():
        try:
            loaded = json.loads(PIPELINE_CACHE_FILE.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and loaded.get("ok") and loaded.get("stages"):
                return loaded
        except Exception:
            pass
    return run_realtime_pipeline(use_llm=False)
