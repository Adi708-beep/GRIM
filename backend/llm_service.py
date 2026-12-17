"""OpenRouter LLM service wrapping realtime_enso_llm for GRIM API endpoints."""

from __future__ import annotations

import json
from pathlib import Path
import sys
from typing import Any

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
    predict_with_features,
)


def get_openrouter_status() -> dict[str, Any]:
    """Return current .env OpenRouter configuration + live /auth/key check."""
    cfg = r._get_openrouter_config()
    has_key = r._has_valid_api_key(cfg["api_key"])
    auth = r.verify_openrouter_connection() if has_key else {"ok": False, "error": "API key not set"}
    return {
        "configured": has_key,
        "model": cfg["model"],
        "base_url": cfg["base_url"],
        "auth": auth,
    }


def run_live_forecast_bundle(query: str, use_llm: bool = True) -> dict[str, Any]:
    """
    Execute a fresh live forecast (NOAA + Pacific advisory + Ridge ML + optional
    OpenRouter tool-calling agent), returning full dashboard telemetry and diagnostics.
    """
    res = (
        r.run_realtime_enso_agent(user_query=query, verbose=False)
        if use_llm
        else r.run_python_orchestrated_fallback()
    )
    if not res.get("ok"):
        return res

    obs = res.get("pacific_observations") or r._compute_pacific_trend(res["history_13"])
    inference = predict_with_features(res["history_13"])
    res["prediction"] = inference["prediction"]
    res["engineered_features"] = inference["engineered_features"]
    res["pacific_observations"] = obs
    res["extended_history"] = get_extended_history(res["history_13"], months=60)
    res["sst_grid"] = fetch_pacific_sst_grid(
        latest_oni=float(obs["latest_oni_c"]),
        latest_roni=float(obs["latest_roni_c"]),
        latest_soi=float(obs["latest_soi_3m"]),
        latest_month=res["latest_month"],
    )
    res["regions"] = build_enso_regions(
        latest_oni=float(obs["latest_oni_c"]),
        latest_roni=float(obs["latest_roni_c"]),
        latest_soi=float(obs["latest_soi_3m"]),
        pred_oni=float(inference["prediction"]["predicted_oni_next_month"]),
        pred_phase=str(inference["prediction"]["predicted_phase"]),
        sst_grid=res["sst_grid"],
    )
    res["peak_stream"] = get_peak_anomaly_stream()
    res["impact_matrix"] = get_monthly_impact_matrix(res["history_13"])
    if "evidence" not in res:
        res["evidence"] = r.retrieve_enso_evidence(
            f"{res['prediction']['predicted_phase']} India summer monsoon agriculture IOD spring barrier",
            top_k=4,
        )
    return res


def explain_custom_history(
    history_rows: list[dict[str, Any]],
    question: str,
    use_llm: bool = False,
) -> dict[str, Any]:
    """Run Ridge ML inference on custom 13+ rows and optionally generate LLM narrative."""
    inference = predict_with_features(history_rows)
    pred = inference["prediction"]
    evidence = r.retrieve_enso_evidence(
        f"{pred['predicted_phase']} India summer monsoon agriculture IOD spring predictability barrier",
        top_k=4,
    )
    ts = r._current_timestamps()
    cfg = r._get_openrouter_config()
    has_key = r._has_valid_api_key(cfg["api_key"])

    answer = ""
    mode = "deterministic_custom_ml"
    llm_error = None
    if use_llm and has_key:
        try:
            client = r.get_openrouter_client()
            answer = r._explain_with_llm_text_only(
                client,
                cfg["model"],
                question,
                {
                    **ts,
                    "data_source": "custom_user_history",
                    "latest_month": pred["prediction_date"],
                    "history_13": history_rows[-13:],
                    "prediction": pred,
                    "evidence": evidence,
                },
            )
            if answer:
                mode = "custom_ml_plus_llm_explanation"
        except Exception as exc:
            llm_error = str(exc)

    if not answer:
        ev_text = "\n".join(f"- {s['text']}" for s in evidence["snippets"])
        answer = (
            f"Custom 13-Month Ridge Forecast ({pred['prediction_date']} -> {pred['target_month']}): "
            f"Predicted ONI = {pred['predicted_oni_next_month']:+.4f} C ({pred['predicted_phase']}).\n\n"
            f"Retrieved Scientific Context:\n{ev_text}\n\n"
            f"Caveat: {pred['confidence_note']}"
        )

    return {
        "ok": True,
        "mode": mode,
        "model_llm": cfg["model"] if mode.endswith("explanation") else None,
        "llm_error": llm_error,
        **ts,
        "prediction": pred,
        "engineered_features": inference["engineered_features"],
        "evidence": evidence,
        "answer": answer,
    }


def chat_with_assistant(
    question: str,
    use_live_tools: bool = True,
    context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Answer user follow-up questions using OpenRouter tool calling or verified context."""
    cfg = r._get_openrouter_config()
    has_key = r._has_valid_api_key(cfg["api_key"])
    ts = r._current_timestamps()

    if use_live_tools and has_key:
        res = r.run_realtime_enso_agent(user_query=question, verbose=False)
        if res.get("ok"):
            return {
                "ok": True,
                "mode": res.get("mode"),
                "model_llm": res.get("model_llm", cfg["model"]),
                "data_source": res.get("data_source"),
                "tool_trace": res.get("tool_trace", []),
                "llm_tool_error": res.get("llm_tool_error"),
                "llm_explanation_error": res.get("llm_explanation_error"),
                "answer": res.get("answer") or res.get("summary", ""),
                **ts,
            }

    evidence = r.retrieve_enso_evidence(question, top_k=4)
    if has_key and context:
        try:
            client = r.get_openrouter_client()
            resp = client.chat.completions.create(
                model=cfg["model"],
                temperature=0.2,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You are GRIM's climate-ML assistant. Answer using ONLY the "
                            "verified ENSO context and evidence below. Never fabricate numbers "
                            "or claim deterministic drought/flood outcomes."
                        ),
                    },
                    {
                        "role": "user",
                        "content": (
                            f"Question: {question}\n\n"
                            f"Verified context:\n{json.dumps({'context': context, 'evidence': evidence}, default=str)}"
                        ),
                    },
                ],
            )
            text = (resp.choices[0].message.content or "").strip()
            if text:
                return {
                    "ok": True,
                    "mode": "llm_context_qa",
                    "model_llm": cfg["model"],
                    "tool_trace": [],
                    "answer": text,
                    **ts,
                }
        except Exception as exc:
            llm_err = str(exc)
    else:
        llm_err = None if has_key else "OPENROUTER_API_KEY not configured."

    snippets = "\n".join(f"- {s['text']}" for s in evidence["snippets"])
    return {
        "ok": True,
        "mode": "deterministic_evidence_qa",
        "model_llm": None,
        "tool_trace": [],
        "llm_explanation_error": llm_err,
        "answer": f"Grounded ENSO Scientific Evidence for '{question}':\n{snippets}",
        **ts,
    }
