"""
================================================================================
FINAL YEAR PROJECT — STREAMLIT DEMO UI (LIVE + CSV + HISTORICAL REPLAY)
================================================================================
Location: ENSO_Preprocessing/app.py
Run with: uv run streamlit run app.py
================================================================================
"""

from datetime import datetime, timezone
from pathlib import Path
import sys
from zoneinfo import ZoneInfo

import pandas as pd
import streamlit as st

PROJECT_ROOT = Path(__file__).resolve().parent
SRC_DIR = PROJECT_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from enso_preprocessing.predict_next import predict_from_history  # noqa: E402
from realtime_enso_llm import (  # noqa: E402
    _explain_with_llm_text_only,
    _get_openrouter_config,
    _has_valid_api_key,
    get_openrouter_client,
    retrieve_enso_evidence,
    run_python_orchestrated_fallback,
    run_realtime_enso_agent,
    verify_openrouter_connection,
)

CLEANED_CSV = PROJECT_ROOT / "data" / "enso_cleaned.csv"

HISTORICAL_PRESETS = {
    "Custom date selection": None,
    "1997-05-01 (1997-98 Super El Nino onset)": "1997-05-01",
    "2010-06-01 (2010-11 La Nina onset)": "2010-06-01",
    "2015-04-01 (2015-16 Strong El Nino build-up)": "2015-04-01",
    "2023-05-01 (2023-24 El Nino onset)": "2023-05-01",
}


@st.cache_data
def load_cleaned_enso() -> pd.DataFrame:
    """Load static complete monthly rows from data/enso_cleaned.csv."""
    df = pd.read_csv(CLEANED_CSV)
    if "date" not in df.columns:
        df["date"] = pd.to_datetime(
            dict(year=df["year"], month=df["month"], day=1), errors="coerce"
        )
    else:
        df["date"] = pd.to_datetime(df["date"], errors="coerce")

    for col in ("year", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"):
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    df = (
        df.dropna(subset=["date", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"])
        .sort_values("date")
        .drop_duplicates(subset=["date"], keep="first")
        .reset_index(drop=True)
    )
    df["month"] = df["month"].astype(int)
    return df


def _phase_badge_color(text: str) -> str:
    """Choose Streamlit status badge color from ENSO phase/advisory text."""
    lower = text.lower()
    if "niño" in lower or "nino" in lower:
        return "red"
    if "niña" in lower or "nina" in lower:
        return "blue"
    return "green"


def _concise_summary(text: str, max_chars: int = 420) -> str:
    """Return a clean 2-4 line summary excerpt for the top Pacific status panel."""
    if not text:
        return "No live Pacific advisory text available."
    clean = " ".join(text.split())
    if len(clean) <= max_chars:
        return clean
    clipped = clean[:max_chars].rsplit(" ", 1)[0]
    return clipped + "..."


def render_live_status_header(res: dict, click_now_ist: datetime, click_now_utc: datetime) -> None:
    """Render dynamic timestamp, live Pacific/global El Nino status, and provenance."""
    adv = res.get("pacific_advisory") or {}
    obs = res.get("pacific_observations") or {}
    data_source = res.get("data_source", "unknown")
    adv_source = adv.get("source", "unavailable")

    ist_str = res.get("fetched_at_ist") or click_now_ist.strftime("%Y-%m-%d %H:%M:%S IST")
    utc_str = res.get("fetched_at_utc") or click_now_utc.strftime("%Y-%m-%d %H:%M:%S UTC")
    cal_date = res.get("current_date") or click_now_ist.strftime("%Y-%m-%d")

    with st.container(border=True):
        st.subheader("Current Status & Report Timestamp")
        ts_cols = st.columns(3)
        ts_cols[0].markdown(
            f"**Report Generated (Current Date & Time):**  \n`{ist_str}` (`{utc_str.split()[-2]} UTC`)"
        )
        ts_cols[1].markdown(f"**Current Calendar Date:**  \n`{cal_date}`")
        num_color = "green" if data_source == "live_noaa" else "orange"
        adv_color = (
            "green"
            if adv_source == "live_noaa_advisory"
            else ("blue" if adv_source == "live_web_advisory" else "orange")
        )
        ts_cols[2].markdown(
            f"**Numeric Source:** :{num_color}[`{data_source}`]  \n"
            f"**Advisory Source:** :{adv_color}[`{adv_source}`]"
        )

        alert_status = adv.get("alert_status") or (
            f"Latest Observed: {obs.get('latest_observed_phase', 'Unknown')}"
        )
        adv_date = adv.get("advisory_date", "Unknown")
        badge_color = _phase_badge_color(alert_status)

        st.markdown(
            f"### Current Global / Pacific El Niño Status: :{badge_color}[{alert_status}]"
        )
        st.caption(
            f"Advisory Issue Date: {adv_date} | "
            f"Latest Pacific Observations ({obs.get('latest_month', 'N/A')}): "
            f"ONI = {obs.get('latest_oni_c', 'N/A')} °C, "
            f"RONI = {obs.get('latest_roni_c', 'N/A')} °C, "
            f"SOI (3m) = {obs.get('latest_soi_3m', 'N/A')} | "
            f"3–6m Trend: {obs.get('trend_description', 'N/A')}"
        )
        st.write(_concise_summary(adv.get("pacific_summary", "")))


def render_prediction_card(
    pred: dict,
    data_source: str,
    history_df: pd.DataFrame | None = None,
    actual_next_oni: float | None = None,
    show_source_badge: bool = True,
) -> None:
    """Render prediction KPIs, optional source badge, and 13-month trend chart."""
    if show_source_badge:
        badge_color = "green" if data_source == "live_noaa" else "orange"
        st.markdown(f"**Data Source:** :{badge_color}[`{data_source}`]")

    cols = st.columns(4 if actual_next_oni is not None else 3)
    cols[0].metric(
        "Forecast Origin -> Target",
        f"{pred.get('target_month', 'Next Month')}",
        delta=f"Origin: {pred['prediction_date']}",
        delta_color="off",
    )
    cols[1].metric(
        "Predicted Next-Month ONI",
        f"{pred['predicted_oni_next_month']:+.4f} °C",
    )
    cols[2].metric("Predicted ENSO Phase", pred["predicted_phase"])

    if actual_next_oni is not None:
        err = abs(pred["predicted_oni_next_month"] - actual_next_oni)
        cols[3].metric(
            "Actual Observed ONI",
            f"{actual_next_oni:+.2f} °C",
            delta=f"|Error|: {err:.4f} °C",
            delta_color="off",
        )

    st.info(pred["confidence_note"])

    if history_df is not None and not history_df.empty:
        chart_df = history_df.copy()
        if "date" in chart_df.columns:
            chart_df["date"] = pd.to_datetime(chart_df["date"])
            chart_df = chart_df.set_index("date")
        st.line_chart(chart_df[["oni_anomaly_c", "roni_anomaly_c", "soi_3month"]])
        with st.expander(f"Inspect 13-month input window (source: {data_source})"):
            st.dataframe(history_df, width="stretch")


def main() -> None:
    st.set_page_config(
        page_title="ENSO 1-Month ML + LLM Forecast",
        layout="wide",
    )
    st.title("Real-Time ENSO Prediction — Ridge ML + OpenRouter LLM")
    st.caption(
        "Model: Ridge Regression (24 features, 1-month horizon) | "
        "Validation MAE: 0.0783 °C (R² = 0.9814) | "
        "Untouched Test MAE: 0.0939 °C (R² = 0.9827)"
    )

    mode = st.sidebar.radio(
        "Select Mode",
        [
            "Live Auto Forecast",
            "Upload / Manual 13-Month CSV",
            "Historical Replay",
        ],
    )

    cfg = _get_openrouter_config()
    has_key = _has_valid_api_key(cfg["api_key"])
    st.sidebar.markdown("---")
    st.sidebar.write(f"**OpenRouter Model:** `{cfg['model']}`")
    if has_key:
        st.sidebar.success("API Key Status: Connected / Configured in `.env`")
    else:
        st.sidebar.warning("API Key Status: Not set (deterministic fallback active)")

    if has_key and st.sidebar.button("Test OpenRouter API"):
        st.session_state["openrouter_health"] = verify_openrouter_connection()

    health = st.session_state.get("openrouter_health")
    if health:
        if health.get("ok"):
            st.sidebar.caption(f"Live auth check: HTTP {health.get('status_code', 200)} OK")
        else:
            st.sidebar.error(f"Auth check failed: {health.get('error')}")

    # -------------------------------------------------------------------------
    # MODE 1: LIVE AUTO FORECAST (NEVER CACHED — FRESH FETCH ON EVERY CLICK)
    # -------------------------------------------------------------------------
    if mode == "Live Auto Forecast":
        st.subheader("Live Auto Forecast (Current Date + Pacific Status + Ridge ML + LLM)")
        use_llm = st.checkbox(
            "Enable OpenRouter LLM tool calling & scientific explanation",
            value=has_key,
            disabled=not has_key,
            key=f"use_llm_{has_key}",
        )
        user_question = st.text_input(
            "Question for assistant",
            value=(
                "Capture the current date and live Pacific/global El Nino status, predict "
                "next month's ONI and phase, and explain India monsoon implications and caveats."
            ),
        )

        if st.button("Run Live Forecast / Generate Current Report", type="primary"):
            click_utc = datetime.now(timezone.utc)
            click_ist = click_utc.astimezone(ZoneInfo("Asia/Kolkata"))
            with st.spinner("Fetching live Pacific ENSO status, NOAA indices, and running Ridge ML..."):
                res = (
                    run_realtime_enso_agent(user_query=user_question, verbose=False)
                    if use_llm
                    else run_python_orchestrated_fallback()
                )

            if not res.get("ok"):
                st.error(f"Forecast failed: {res}")
                with st.expander("Live Fetch Diagnostics"):
                    st.json(res)
                return

            st.caption(
                f"Execution mode: `{res.get('mode')}`"
                + (f" | LLM: `{res.get('model_llm')}`" if res.get("model_llm") else "")
            )
            render_live_status_header(res, click_ist, click_utc)

            if res.get("live_fetch_errors"):
                st.warning(
                    "Live NOAA numeric feed fell back to `local_fallback` (`data/enso_cleaned.csv`): "
                    + "; ".join(res["live_fetch_errors"])
                )
            if res.get("llm_tool_error"):
                st.warning(f"LLM tool-calling fallback triggered: {res['llm_tool_error']}")
            if res.get("llm_explanation_error"):
                st.warning(f"LLM explanation error: {res['llm_explanation_error']}")

            hist_df = pd.DataFrame(res["history_13"])
            render_prediction_card(
                res["prediction"],
                res["data_source"],
                hist_df,
                show_source_badge=False,
            )

            st.subheader("Scientific & India Impact Explanation")
            st.markdown(res.get("answer") or res.get("summary", ""))

            with st.expander("Live Fetch Diagnostics"):
                adv = res.get("pacific_advisory") or {}
                st.json(
                    {
                        "fetched_at_ist": res.get("fetched_at_ist"),
                        "fetched_at_utc": res.get("fetched_at_utc"),
                        "numeric_data_source": res.get("data_source"),
                        "numeric_sources_used": res.get("sources_used", {}),
                        "numeric_errors": res.get("live_fetch_errors", []),
                        "numeric_attempt_diagnostics": res.get("numeric_diagnostics", {}),
                        "advisory_source": adv.get("source"),
                        "advisory_sources": adv.get("sources", []),
                        "advisory_errors": adv.get("errors", []),
                        "advisory_attempt_diagnostics": adv.get("diagnostics", []),
                    }
                )

            if res.get("tool_trace"):
                with st.expander("LLM Tool-Call Trace"):
                    st.json(res["tool_trace"])

    # -------------------------------------------------------------------------
    # MODE 2: UPLOAD / MANUAL 13-MONTH CSV
    # -------------------------------------------------------------------------
    elif mode == "Upload / Manual 13-Month CSV":
        st.subheader("Upload or Edit 13-Month ENSO History")
        st.write(
            "Provide at least 13 consecutive monthly rows sorted oldest -> newest with "
            "`month`, `oni_anomaly_c`, `roni_anomaly_c`, `soi_3month` (optional `date`)."
        )

        cleaned = load_cleaned_enso()
        default_13 = cleaned[
            ["date", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
        ].tail(13).copy()
        default_13["date"] = default_13["date"].dt.date.astype(str)

        st.download_button(
            "Download 13-month CSV template",
            data=default_13.to_csv(index=False),
            file_name="enso_13_months_template.csv",
            mime="text/csv",
        )

        uploaded = st.file_uploader("Upload CSV (optional)", type=["csv"])
        if uploaded is not None:
            input_df = pd.read_csv(uploaded)
        else:
            st.caption("Or edit the 13-month table directly below:")
            input_df = st.data_editor(default_13, num_rows="dynamic", width="stretch")

        generate_narrative = st.checkbox(
            "Generate LLM narrative (if OpenRouter key configured)",
            value=False,
            disabled=not has_key,
            key=f"narrative_llm_{has_key}",
        )

        if st.button("Predict from 13-Month History", type="primary"):
            try:
                pred = predict_from_history(input_df, horizon=1)
                render_prediction_card(pred, "user_csv_or_manual", input_df)
                ev = retrieve_enso_evidence(
                    f"{pred['predicted_phase']} India summer monsoon IOD spring barrier"
                )
                st.subheader("Grounded Scientific Context")
                for snip in ev["snippets"]:
                    st.markdown(f"- {snip['text']}")
                if has_key and generate_narrative:
                    client = get_openrouter_client()
                    narrative = _explain_with_llm_text_only(
                        client,
                        cfg["model"],
                        "Explain this custom 13-month ENSO forecast for India.",
                        {
                            "data_source": "user_csv_or_manual",
                            "latest_month": pred["prediction_date"],
                            "history_13": input_df.tail(13).to_dict(orient="records"),
                            "prediction": pred,
                            "evidence": ev,
                        },
                    )
                    st.markdown(narrative)
            except Exception as exc:
                st.error(f"Validation / prediction error: {exc}")

    # -------------------------------------------------------------------------
    # MODE 3: HISTORICAL REPLAY
    # -------------------------------------------------------------------------
    else:
        st.subheader("Historical Replay (Retrospective Walk-Forward Check)")
        st.warning(
            "HISTORICAL REPLAY: This replays a past 13-month window from data/enso_cleaned.csv "
            "using only past observations up to the selected origin date."
        )

        cleaned = load_cleaned_enso()
        valid_origins = cleaned.iloc[12:]["date"].dt.strftime("%Y-%m-%d").tolist()

        preset_choice = st.selectbox("Quick ENSO historical preset", list(HISTORICAL_PRESETS.keys()))
        preset_date = HISTORICAL_PRESETS[preset_choice]
        default_idx = (
            valid_origins.index(preset_date)
            if preset_date in valid_origins
            else len(valid_origins) - 1
        )
        chosen_date = st.selectbox("Forecast origin date (t)", valid_origins, index=default_idx)

        if st.button("Run Historical Replay", type="primary"):
            origin_dt = pd.Timestamp(chosen_date)
            idx = cleaned.index[cleaned["date"] == origin_dt][0]
            hist_13 = cleaned.iloc[idx - 12 : idx + 1][
                ["date", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
            ].copy()
            hist_13["date"] = hist_13["date"].dt.strftime("%Y-%m-%d")

            pred = predict_from_history(hist_13, horizon=1)
            actual_next = (
                float(cleaned.iloc[idx + 1]["oni_anomaly_c"])
                if idx + 1 < len(cleaned)
                else None
            )
            render_prediction_card(
                pred,
                "historical_replay (data/enso_cleaned.csv)",
                hist_13,
                actual_next_oni=actual_next,
            )


if __name__ == "__main__":
    main()
