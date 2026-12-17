"""
================================================================================
FINAL YEAR PROJECT — REAL-TIME LLM + ML ENSO PREDICTION AGENT
================================================================================
Location: ENSO_Preprocessing/realtime_enso_llm.py

Purpose:
    Connects the trained Ridge 1-month ONI prediction model
    (reports/artifacts/ridge_1m.joblib) to OpenRouter (e.g., Nemotron) using
    strict deterministic tool calling and live Pacific/global ENSO awareness:
      1. get_current_earth_enso_status() — Unified live date/time, Pacific advisory,
                                           and 13-month numeric ENSO history
      2. fetch_live_noaa_enso_data()     — Multi-endpoint NOAA CPC/PSL ONI, RONI, SOI
      3. fetch_live_pacific_enso_status()— Live NOAA CPC advisory + web fallback
      4. fetch_local_fallback_enso()     — Local data/enso_cleaned.csv fallback
      5. predict_enso_from_history()     — Exact feature engineering + Ridge ML
      6. retrieve_enso_evidence()        — TF-IDF retrieval over verified facts
      7. search_live_enso_web()          — Compatible CPC advisory / web wrapper

Guardrails:
    - Never fabricates/hallucinates climate index values or advisory status.
    - Never leaks future observations into lag features.
    - Preserves reports/artifacts/ridge_1m.joblib and feature_columns.txt unchanged.
    - Gracefully degrades to web fallback / local CSV / deterministic orchestration
      with explicit DNS/network diagnostics if live endpoints fail.
================================================================================
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
from html import unescape
import json
import os
from pathlib import Path
import re
import sys
import time
from typing import Any
from urllib.parse import quote_plus
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from openai import OpenAI
import pandas as pd
import requests
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

PROJECT_ROOT = Path(__file__).resolve().parent
SRC_DIR = PROJECT_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from enso_preprocessing.predict_next import (  # noqa: E402
    _load_feature_order,
    predict_from_history,
)

load_dotenv(PROJECT_ROOT / ".env")

DATA_DIR = PROJECT_ROOT / "data"
CLEANED_CSV = DATA_DIR / "enso_cleaned.csv"
KNOWLEDGE_FILE = PROJECT_ROOT / "genai" / "knowledge_base" / "enso_india_facts.md"

HTTP_TIMEOUT = 20
HTTP_MAX_ATTEMPTS = 3
HTTP_BACKOFF_SECONDS = 0.4
HTTP_HEADERS = {
    "User-Agent": "ENSO-Final-Year-Project/1.0 (https://localhost; climate-ml-research)"
}

ONI_URLS = [
    ("cpc_ascii_https", "https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt"),
    ("cpc_ascii_http", "http://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt"),
    ("psl_nina34_corr", "https://psl.noaa.gov/data/correlation/nina34.anom.data"),
    ("psl_nina34_ts", "https://psl.noaa.gov/data/timeseries/month/data/nina34.anom.data"),
]

RONI_URLS = [
    ("cpc_roni_https", "https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt"),
    ("cpc_roni_http", "http://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt"),
    ("psl_roni_ts", "https://psl.noaa.gov/data/timeseries/month/data/roni.data"),
    ("psl_roni_corr_https", "https://psl.noaa.gov/data/correlation/roni.data"),
    ("psl_roni_corr_http", "http://psl.noaa.gov/data/correlation/roni.data"),
]

SOI_URLS = [
    ("cpc_soi_https", "https://www.cpc.ncep.noaa.gov/data/indices/soi"),
    ("cpc_soi_http", "http://www.cpc.ncep.noaa.gov/data/indices/soi"),
    ("cpc_soi_3m", "https://www.cpc.ncep.noaa.gov/data/indices/soi.3m.txt"),
    ("psl_soi_corr", "https://psl.noaa.gov/data/correlation/soi.data"),
    ("psl_soi_ts", "https://psl.noaa.gov/data/timeseries/month/data/soi.data"),
]

ENSO_ADVISORY_URLS = [
    (
        "cpc_enso_discussion_https",
        "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml",
    ),
    (
        "cpc_enso_discussion_http",
        "http://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml",
    ),
    (
        "cpc_enso_advisory_index_https",
        "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/",
    ),
    (
        "cpc_enso_advisory_index_http",
        "http://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/",
    ),
]

DUCKDUCKGO_HTML_URL = "https://html.duckduckgo.com/html/?q={query}"

SEASON_TO_MONTH = {
    "DJF": 1,
    "JFM": 2,
    "FMA": 3,
    "MAM": 4,
    "AMJ": 5,
    "MJJ": 6,
    "JJA": 7,
    "JAS": 8,
    "ASO": 9,
    "SON": 10,
    "OND": 11,
    "NDJ": 12,
}

INLINE_EVIDENCE_CORPUS = [
    (
        "NOAA ONI Thresholds: The Oceanic Nino Index (ONI) is the 3-month running mean "
        "of ERSST.v5 SST anomalies in the Nino 3.4 region. Values >= +0.5 C indicate "
        "El Nino conditions, <= -0.5 C indicate La Nina conditions, and values between "
        "-0.5 C and +0.5 C indicate ENSO-neutral conditions."
    ),
    (
        "Historical Indian Monsoon Link: Historically, El Nino has been associated on "
        "average with weaker Indian Summer Monsoon Rainfall (June-September), whereas "
        "La Nina has been associated on average with normal to stronger monsoon rainfall, "
        "carrying implications for rain-fed kharif agriculture and water storage."
    ),
    (
        "Non-Deterministic Relationship: The ENSO-Indian monsoon teleconnection is "
        "probabilistic rather than deterministic and has shown decadal weakening in "
        "recent decades; not every El Nino causes drought, and not every La Nina yields "
        "excess rainfall."
    ),
    (
        "Indian Ocean Dipole (IOD) Modulation: The Indian Ocean Dipole can modulate, "
        "partially offset, or override ENSO influences on Indian rainfall. A positive IOD "
        "can support moisture convergence toward India even during an El Nino event."
    ),
    (
        "Spring Predictability Barrier: ENSO forecasts issued before or during boreal "
        "spring (March-May) face lower forecast skill due to seasonal reorganization of "
        "tropical Pacific winds and weaker ocean-atmosphere signal-to-noise ratios."
    ),
    (
        "Statistical Forecast Caveat: A 1-month-ahead Ridge regression ONI prediction "
        "(validation MAE 0.0783 C, test MAE 0.0939 C, test R2 0.9827) forecasts a "
        "short-term oceanic index anomaly and is not a deterministic crop, drought, or "
        "flood forecast."
    ),
]

DEFAULT_OPENROUTER_MODEL = "nvidia/nemotron-3.5-lightning:free"


# =============================================================================
# TIME & OPENROUTER CLIENT CONFIGURATION
# =============================================================================
def _current_timestamps() -> dict[str, str]:
    """Capture dynamic UTC and IST (Asia/Kolkata) timestamps on each call."""
    now_utc = datetime.now(timezone.utc)
    now_ist = now_utc.astimezone(ZoneInfo("Asia/Kolkata"))
    return {
        "fetched_at_utc": now_utc.strftime("%Y-%m-%d %H:%M:%S UTC"),
        "fetched_at_ist": now_ist.strftime("%Y-%m-%d %H:%M:%S IST"),
        "report_timestamp_display": (
            f"{now_ist.strftime('%Y-%m-%d %H:%M:%S IST')} "
            f"({now_utc.strftime('%H:%M:%S UTC')})"
        ),
        "current_date": now_ist.strftime("%Y-%m-%d"),
        "current_date_utc": now_utc.strftime("%Y-%m-%d"),
        "iso_utc": now_utc.isoformat(),
    }


def _get_openrouter_config() -> dict[str, str]:
    """Reload .env (override=True) and read OpenRouter settings from environment."""
    env_path = PROJECT_ROOT / ".env"
    if env_path.exists():
        load_dotenv(env_path, override=True)
    return {
        "api_key": os.getenv("OPENROUTER_API_KEY", "").strip(),
        "model": os.getenv("OPENROUTER_MODEL", DEFAULT_OPENROUTER_MODEL).strip()
        or DEFAULT_OPENROUTER_MODEL,
        "base_url": os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip()
        or "https://openrouter.ai/api/v1",
        "site_url": os.getenv("OPENROUTER_SITE_URL", "http://localhost:8501").strip()
        or "http://localhost:8501",
        "app_name": os.getenv("OPENROUTER_APP_NAME", "ENSO-Final-Year-Project").strip()
        or "ENSO-Final-Year-Project",
    }


def _has_valid_api_key(api_key: str) -> bool:
    """Return True if an OpenRouter API key looks configured (not empty/placeholder)."""
    return bool(api_key) and api_key != "your_openrouter_key_here"


def verify_openrouter_connection() -> dict[str, Any]:
    """Verify the configured OpenRouter API key against /auth/key without spending tokens."""
    cfg = _get_openrouter_config()
    if not _has_valid_api_key(cfg["api_key"]):
        return {
            "ok": False,
            "model": cfg["model"],
            "error": "OPENROUTER_API_KEY is missing or placeholder in .env.",
        }
    auth_url = cfg["base_url"].rstrip("/") + "/auth/key"
    try:
        resp = requests.get(
            auth_url,
            headers={"Authorization": f"Bearer {cfg['api_key']}"},
            timeout=10,
        )
        if resp.status_code == 200:
            return {"ok": True, "status_code": 200, "model": cfg["model"]}
        return {
            "ok": False,
            "status_code": resp.status_code,
            "model": cfg["model"],
            "error": resp.text[:300],
        }
    except Exception as exc:
        return {"ok": False, "model": cfg["model"], "error": str(exc)}


def get_openrouter_client() -> OpenAI:
    """Instantiate an OpenAI SDK client pointed at OpenRouter."""
    cfg = _get_openrouter_config()
    if not _has_valid_api_key(cfg["api_key"]):
        raise RuntimeError(
            "OPENROUTER_API_KEY is missing or still set to the placeholder in .env."
        )
    return OpenAI(
        base_url=cfg["base_url"],
        api_key=cfg["api_key"],
        default_headers={
            "HTTP-Referer": cfg["site_url"],
            "X-Title": cfg["app_name"],
        },
    )


# =============================================================================
# HTTP RETRY SESSION & PARSERS
# =============================================================================
def _format_request_exception(exc: Exception) -> str:
    """Summarize connection/DNS/TLS/HTTP error clearly for diagnostics."""
    msg = str(exc)
    lower = msg.lower()
    if any(
        token in lower
        for token in (
            "getaddrinfo",
            "name resolution",
            "nameresolutionerror",
            "nodename nor servname",
            "failed to resolve",
        )
    ):
        return f"DNS resolution error: {msg}"
    if "403" in lower and "not allowed by policy" in lower:
        return f"Network blocked by policy (403): {msg}"
    return msg


def _http_get_with_retries(
    session: requests.Session,
    url: str,
    max_attempts: int = HTTP_MAX_ATTEMPTS,
) -> tuple[str | None, dict[str, Any]]:
    """Fetch URL using a shared Session with retries and structured diagnostics."""
    last_error = ""
    last_status: int | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            resp = session.get(url, headers=HTTP_HEADERS, timeout=HTTP_TIMEOUT)
            last_status = resp.status_code
            resp.raise_for_status()
            return resp.text, {
                "url": url,
                "ok": True,
                "status_code": resp.status_code,
                "attempts": attempt,
            }
        except Exception as exc:
            last_error = _format_request_exception(exc)
            # Do not retry deterministic 404 Not Found responses
            if last_status == 404:
                break
            if attempt < max_attempts:
                time.sleep(HTTP_BACKOFF_SECONDS * attempt)

    return None, {
        "url": url,
        "ok": False,
        "status_code": last_status,
        "attempts": attempt,
        "error": last_error,
    }


def _is_missing_sentinel(val: float, sentinel_abs_min: float = 9.0) -> bool:
    """Check NOAA missing-value sentinels (-9999, -999.9, -99.9, -9.9, |v| > 90)."""
    if abs(val) > 90:
        return True
    if sentinel_abs_min <= 9.0 and abs(val) >= sentinel_abs_min and abs(abs(val) - 9.9) < 0.15:
        return True
    return False


def _parse_cpc_3m_ascii(text: str, col_name: str) -> pd.DataFrame:
    """
    Parse CPC 3-month seasonal ASCII tables:
      - oni.ascii.txt : SEAS YR TOTAL ANOM
      - RONI.ascii.txt: SEAS YR ANOM
    """
    rows: list[dict[str, Any]] = []
    for raw_line in text.splitlines():
        parts = raw_line.strip().split()
        if len(parts) < 3:
            continue
        seas = parts[0].upper()
        if seas not in SEASON_TO_MONTH:
            continue
        try:
            year = int(parts[1])
            val = float(parts[-1])
        except ValueError:
            continue
        if _is_missing_sentinel(val):
            continue
        rows.append(
            {
                "year": year,
                "month": SEASON_TO_MONTH[seas],
                col_name: val,
            }
        )
    return pd.DataFrame(rows)


def _parse_fixed_year_12m_table(
    text: str,
    col_name: str,
    sentinel_abs_min: float = 9.0,
) -> pd.DataFrame:
    """
    Parse NOAA 12-column monthly tables (CPC soi/soi.3m.txt or PSL .data).
    Handles concatenated negative sentinel values such as '-1.1-999.9' via
    fixed-width 6-char slices when line length matches, with regex fallback.
    """
    rows: list[dict[str, Any]] = []
    for raw_line in text.splitlines():
        line = raw_line.rstrip("\r\n")
        stripped = line.lstrip()
        if not stripped or len(stripped) < 4 or not stripped[:4].isdigit():
            continue
        tokens_after_year = stripped[4:].strip()
        if not tokens_after_year:
            continue

        year = int(stripped[:4])
        matches = re.findall(r"-?\d+(?:\.\d+)?", stripped[4:])
        values: list[float] = []
        if len(matches) == 12:
            values = [float(m) for m in matches]
        elif len(stripped) >= 76:
            chunks = [stripped[4 + i * 6 : 4 + (i + 1) * 6].strip() for i in range(12)]
            try:
                values = [float(c) for c in chunks]
            except ValueError:
                values = []

        if len(values) != 12:
            continue

        for month_idx, val in enumerate(values, start=1):
            if _is_missing_sentinel(val, sentinel_abs_min=sentinel_abs_min):
                continue
            rows.append({"year": year, "month": month_idx, col_name: val})

    return pd.DataFrame(rows)


def _rolling_3m_centered(
    df_monthly: pd.DataFrame,
    raw_col: str,
    target_col: str,
    decimals: int,
) -> pd.DataFrame:
    """Compute centered 3-month rolling mean on contiguous monthly series."""
    ordered = df_monthly.sort_values(["year", "month"]).drop_duplicates(
        subset=["year", "month"], keep="last"
    ).reset_index(drop=True)
    if ordered.empty:
        return pd.DataFrame(columns=["year", "month", target_col])
    ym = ordered["year"] * 12 + ordered["month"]
    if not (ym.diff().dropna() == 1).all():
        # Reindex to contiguous monthly grid before rolling so gaps produce NaN safely
        idx_dates = pd.to_datetime(
            dict(year=ordered["year"], month=ordered["month"], day=1)
        )
        ordered = ordered.assign(_dt=idx_dates).set_index("_dt").asfreq("MS")
        ordered["year"] = ordered.index.year
        ordered["month"] = ordered.index.month

    ordered[target_col] = (
        ordered[raw_col]
        .rolling(window=3, center=True, min_periods=3)
        .mean()
        .round(decimals)
    )
    return ordered.dropna(subset=[target_col])[["year", "month", target_col]].reset_index(
        drop=True
    )


def _fetch_live_oni(session: requests.Session) -> tuple[pd.DataFrame, str, list[dict[str, Any]]]:
    """Fetch live ONI / Nino 3.4 anomaly across CPC HTTPS/HTTP and PSL endpoints."""
    diagnostics: list[dict[str, Any]] = []
    for kind, url in ONI_URLS:
        text, diag = _http_get_with_retries(session, url)
        diagnostics.append(diag)
        if not text:
            continue

        if kind.startswith("cpc_ascii"):
            df = _parse_cpc_3m_ascii(text, "oni_anomaly_c")
            if not df.empty:
                return df, url, diagnostics
            diag["ok"] = False
            diag["error"] = "Parsed 0 rows from CPC oni.ascii.txt"
        else:
            df_m = _parse_fixed_year_12m_table(text, "nina34_anom", sentinel_abs_min=9.0)
            df = _rolling_3m_centered(df_m, "nina34_anom", "oni_anomaly_c", decimals=2)
            if not df.empty:
                return df, f"{url} (3m rolling)", diagnostics
            diag["ok"] = False
            diag["error"] = "Parsed 0 rows from PSL nina34.anom.data"

    raise RuntimeError("; ".join(f"{d['url']}: {d.get('error')}" for d in diagnostics))


def _fetch_live_roni(session: requests.Session) -> tuple[pd.DataFrame, str, list[dict[str, Any]]]:
    """Fetch live 3-month RONI from CPC RONI.ascii.txt or PSL roni.data."""
    diagnostics: list[dict[str, Any]] = []
    for kind, url in RONI_URLS:
        text, diag = _http_get_with_retries(session, url)
        diagnostics.append(diag)
        if not text:
            continue

        if kind.startswith("cpc_roni"):
            df = _parse_cpc_3m_ascii(text, "roni_anomaly_c")
            if not df.empty:
                return df, url, diagnostics
            diag["ok"] = False
            diag["error"] = "Parsed 0 rows from CPC RONI.ascii.txt"
        else:
            df_m = _parse_fixed_year_12m_table(text, "roni_monthly", sentinel_abs_min=9.0)
            df = _rolling_3m_centered(df_m, "roni_monthly", "roni_anomaly_c", decimals=2)
            if not df.empty:
                return df, f"{url} (3m rolling)", diagnostics
            diag["ok"] = False
            diag["error"] = "Parsed 0 rows from PSL roni.data"

    raise RuntimeError("; ".join(f"{d['url']}: {d.get('error')}" for d in diagnostics))


def _fetch_live_soi(session: requests.Session) -> tuple[pd.DataFrame, str, list[dict[str, Any]]]:
    """Fetch live 3-month standardized SOI from CPC soi / soi.3m.txt or PSL soi.data."""
    diagnostics: list[dict[str, Any]] = []
    for kind, url in SOI_URLS:
        text, diag = _http_get_with_retries(session, url)
        diagnostics.append(diag)
        if not text:
            continue

        if kind in ("cpc_soi_https", "cpc_soi_http"):
            if "STANDARDIZED" in text:
                std_section = text.split("STANDARDIZED", maxsplit=1)[1]
                df_m = _parse_fixed_year_12m_table(
                    std_section, "soi_monthly", sentinel_abs_min=90.0
                )
                df = _rolling_3m_centered(df_m, "soi_monthly", "soi_3month", decimals=1)
                if not df.empty:
                    return df, f"{url} (STANDARDIZED 3m rolling)", diagnostics
            diag["ok"] = False
            diag["error"] = "STANDARDIZED section missing or empty in CPC soi"
        elif kind == "cpc_soi_3m":
            df = _parse_fixed_year_12m_table(text, "soi_3month", sentinel_abs_min=90.0)
            if not df.empty:
                return df, url, diagnostics
            diag["ok"] = False
            diag["error"] = "Parsed 0 rows from CPC soi.3m.txt"
        else:
            df_m = _parse_fixed_year_12m_table(text, "soi_monthly", sentinel_abs_min=90.0)
            df = _rolling_3m_centered(df_m, "soi_monthly", "soi_3month", decimals=1)
            if not df.empty:
                return df, f"{url} (3m rolling)", diagnostics
            diag["ok"] = False
            diag["error"] = "Parsed 0 rows from PSL soi.data"

    raise RuntimeError("; ".join(f"{d['url']}: {d.get('error')}" for d in diagnostics))


def _format_history_13(
    df: pd.DataFrame,
    source: str,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Extract and validate the latest 13 consecutive monthly rows relative to current date."""
    ts = _current_timestamps()
    clean = df.copy()
    for col in ("year", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"):
        clean[col] = pd.to_numeric(clean[col], errors="coerce")

    clean = clean.dropna(
        subset=["year", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    ).copy()
    clean["year"] = clean["year"].astype(int)
    clean["month"] = clean["month"].astype(int)
    clean["date"] = pd.to_datetime(
        dict(year=clean["year"], month=clean["month"], day=1), errors="coerce"
    )
    max_allowed_month = pd.Timestamp(ts["current_date"]).replace(day=1)
    clean = (
        clean[clean["date"].notna() & (clean["date"] <= max_allowed_month)]
        .sort_values("date")
        .drop_duplicates(subset=["date"], keep="last")
        .reset_index(drop=True)
    )

    if len(clean) < 13:
        out = {
            "ok": False,
            "source": source,
            **ts,
            "errors": [f"Need at least 13 aligned monthly rows; found {len(clean)}."],
        }
        if extra:
            out.update(extra)
        return out

    last13 = clean.tail(13).reset_index(drop=True)
    ym = last13["year"] * 12 + last13["month"]
    if not (ym.diff().dropna() == 1).all():
        out = {
            "ok": False,
            "source": source,
            **ts,
            "errors": ["Latest 13 aligned months contain a calendar gap."],
        }
        if extra:
            out.update(extra)
        return out

    history_13 = [
        {
            "date": row["date"].date().isoformat(),
            "year": int(row["year"]),
            "month": int(row["month"]),
            "oni_anomaly_c": round(float(row["oni_anomaly_c"]), 4),
            "roni_anomaly_c": round(float(row["roni_anomaly_c"]), 4),
            "soi_3month": round(float(row["soi_3month"]), 4),
        }
        for _, row in last13.iterrows()
    ]

    latest_dt = last13["date"].iloc[-1]
    target_dt = latest_dt + pd.DateOffset(months=1)
    out: dict[str, Any] = {
        "ok": True,
        "source": source,
        **ts,
        "latest_month": latest_dt.date().isoformat(),
        "predicted_target_month": target_dt.date().isoformat(),
        "row_count": len(history_13),
        "history_13": history_13,
    }
    if extra:
        out.update(extra)
    return out


# =============================================================================
# DETERMINISTIC TOOLS (EXPOSED TO LLM & ORCHESTRATOR)
# =============================================================================
def fetch_live_noaa_enso_data() -> dict[str, Any]:
    """
    Fetch real-time monthly ONI, RONI, and 3-month SOI from NOAA CPC/PSL with
    Session retries and alternate endpoints, inner-join on (year, month), and
    return the latest 13 consecutive months relative to the current date.
    """
    ts = _current_timestamps()
    errors: list[str] = []
    sources_used: dict[str, str] = {}
    frames: dict[str, pd.DataFrame] = {}
    all_diagnostics: dict[str, list[dict[str, Any]]] = {}

    with requests.Session() as session:
        for name, fetcher in (
            ("oni", _fetch_live_oni),
            ("roni", _fetch_live_roni),
            ("soi", _fetch_live_soi),
        ):
            try:
                df_part, used_url, diags = fetcher(session)
                frames[name] = df_part
                sources_used[name] = used_url
                all_diagnostics[name] = diags
            except Exception as exc:
                errors.append(f"{name}: {exc}")
                all_diagnostics[name] = [{"ok": False, "error": str(exc)}]

    if errors or len(frames) != 3:
        return {
            "ok": False,
            "source": "live_noaa",
            **ts,
            "errors": errors or ["Incomplete NOAA data fetch."],
            "diagnostics": all_diagnostics,
        }

    merged = (
        frames["oni"]
        .merge(frames["roni"], on=["year", "month"], how="inner")
        .merge(frames["soi"], on=["year", "month"], how="inner")
    )
    return _format_history_13(
        merged,
        source="live_noaa",
        extra={
            "sources_used": sources_used,
            "diagnostics": all_diagnostics,
            "errors": [],
        },
    )


def fetch_local_fallback_enso() -> dict[str, Any]:
    """
    Load the latest 13 complete consecutive months from data/enso_cleaned.csv
    as a safe offline fallback when all live NOAA numeric feeds fail.
    """
    ts = _current_timestamps()
    if not CLEANED_CSV.exists():
        return {
            "ok": False,
            "source": "local_fallback",
            **ts,
            "errors": [f"Fallback file not found: {CLEANED_CSV}"],
        }

    try:
        df = pd.read_csv(CLEANED_CSV)
        if "year" not in df.columns or "month" not in df.columns:
            if "date" not in df.columns:
                return {
                    "ok": False,
                    "source": "local_fallback",
                    **ts,
                    "errors": ["enso_cleaned.csv lacks year/month and date columns."],
                }
            dt = pd.to_datetime(df["date"], errors="coerce")
            df["year"] = dt.dt.year
            df["month"] = dt.dt.month

        return _format_history_13(
            df,
            source="local_fallback",
            extra={"file_path": str(CLEANED_CSV.relative_to(PROJECT_ROOT))},
        )
    except Exception as exc:
        return {
            "ok": False,
            "source": "local_fallback",
            **ts,
            "errors": [str(exc)],
        }


def _strip_html(raw_html: str) -> str:
    """Strip HTML comments, scripts, styles, and tags cleanly."""
    cleaned = re.sub(r"<!--.*?-->", " ", raw_html, flags=re.DOTALL)
    cleaned = re.sub(
        r"<(script|style)\b[^>]*>.*?</\1>",
        " ",
        cleaned,
        flags=re.IGNORECASE | re.DOTALL,
    )
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def _extract_advisory_fields(text: str) -> tuple[str, str, str]:
    """Extract advisory issue date, ENSO Alert System Status, and focused summary."""
    date_match = re.search(
        r"issued\s+by\s+CLIMATE\s+PREDICTION\s+CENTER(?:/NCEP/NWS)?\s+"
        r"(\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})",
        text,
        flags=re.IGNORECASE,
    )
    if not date_match:
        date_match = re.search(
            r"(\d{1,2}\s+(?:January|February|March|April|May|June|July|August|"
            r"September|October|November|December)\s+\d{4})",
            text,
            flags=re.IGNORECASE,
        )
    advisory_date = date_match.group(1).strip() if date_match else "Unknown"

    status_match = re.search(
        r"ENSO\s+Alert\s+System\s+Status\s*:\s*(.+?)(?=\s+(?:Synopsis|Discussion|Summary|$))",
        text,
        flags=re.IGNORECASE,
    )
    if not status_match:
        status_match = re.search(
            r"((?:El\s+Ni[ñn]o|La\s+Ni[ñn]a|ENSO[- ]Neutral)\s+(?:Advisory|Watch|Alert))",
            text,
            flags=re.IGNORECASE,
        )
    alert_status = (
        status_match.group(1).strip(" .:-")
        if status_match
        else "See Pacific advisory summary"
    )

    synopsis_idx = text.find("Synopsis")
    if synopsis_idx > 160:
        focused = text[synopsis_idx - 160 :]
    else:
        focused = text
    return advisory_date, alert_status, focused[:2500]


def _web_search_fallback_enso_status(session: requests.Session) -> dict[str, Any]:
    """Fallback web-search query for current NOAA CPC ENSO status when direct NOAA fails."""
    query = "NOAA CPC ENSO Diagnostic Discussion current status El Nino La Nina Pacific Ocean"
    errors: list[str] = []

    try:
        from ddgs import DDGS  # type: ignore

        results = list(DDGS().text(query, max_results=5))
        if results:
            snippets = [
                f"{r.get('title', '')}: {r.get('body', '')}"
                for r in results
                if r.get("body")
            ]
            combined = " | ".join(snippets)
            adv_date, alert_status, summary = _extract_advisory_fields(combined)
            return {
                "ok": True,
                "source": "live_web_advisory",
                "advisory_date": adv_date,
                "alert_status": alert_status,
                "pacific_summary": summary,
                "sources": [r.get("href", "") for r in results if r.get("href")],
                "errors": [],
            }
    except Exception as exc:
        errors.append(f"ddgs: {exc}")

    search_url = DUCKDUCKGO_HTML_URL.format(query=quote_plus(query))
    html_text, diag = _http_get_with_retries(session, search_url, max_attempts=2)
    if html_text:
        titles = re.findall(
            r'class="result__a"[^>]*>(.*?)</a>', html_text, flags=re.DOTALL
        )
        bodies = re.findall(
            r'class="result__snippet"[^>]*>(.*?)</a>', html_text, flags=re.DOTALL
        )
        snippets = [
            f"{_strip_html(t)}: {_strip_html(b)}"
            for t, b in zip(titles[:5], bodies[:5])
            if _strip_html(b)
        ]
        if snippets:
            combined = " | ".join(snippets)
            adv_date, alert_status, summary = _extract_advisory_fields(combined)
            return {
                "ok": True,
                "source": "live_web_advisory",
                "advisory_date": adv_date,
                "alert_status": alert_status,
                "pacific_summary": summary,
                "sources": [search_url],
                "errors": errors,
            }
        errors.append("DuckDuckGo HTML returned 0 snippets")
    else:
        errors.append(f"duckduckgo_html: {diag.get('error')}")

    return {
        "ok": False,
        "source": "unavailable",
        "advisory_date": "Unavailable",
        "alert_status": "Live advisory unavailable",
        "pacific_summary": "",
        "sources": [],
        "errors": errors,
    }


def fetch_live_pacific_enso_status() -> dict[str, Any]:
    """
    Fetch current Pacific/global ENSO advisory status from NOAA CPC (with retries,
    HTTP fallback, and web-search fallback if direct NOAA URLs fail).
    """
    ts = _current_timestamps()
    diagnostics: list[dict[str, Any]] = []
    errors: list[str] = []

    with requests.Session() as session:
        for _, url in ENSO_ADVISORY_URLS:
            raw_html, diag = _http_get_with_retries(session, url)
            diagnostics.append(diag)
            if not raw_html:
                errors.append(f"{url}: {diag.get('error')}")
                continue

            cleaned = _strip_html(raw_html)
            advisory_date, alert_status, pacific_summary = _extract_advisory_fields(
                cleaned
            )
            if pacific_summary:
                return {
                    "ok": True,
                    "source": "live_noaa_advisory",
                    "fetched_at_utc": ts["fetched_at_utc"],
                    "fetched_at_ist": ts["fetched_at_ist"],
                    "current_date": ts["current_date"],
                    "advisory_date": advisory_date,
                    "alert_status": alert_status,
                    "pacific_summary": pacific_summary,
                    "sources": [url],
                    "diagnostics": diagnostics,
                    "errors": errors,
                }

        web_fb = _web_search_fallback_enso_status(session)
        return {
            "ok": bool(web_fb.get("ok")),
            "source": web_fb.get("source", "unavailable"),
            "fetched_at_utc": ts["fetched_at_utc"],
            "fetched_at_ist": ts["fetched_at_ist"],
            "current_date": ts["current_date"],
            "advisory_date": web_fb.get("advisory_date", "Unavailable"),
            "alert_status": web_fb.get("alert_status", "Live advisory unavailable"),
            "pacific_summary": web_fb.get("pacific_summary", ""),
            "sources": web_fb.get("sources", []),
            "diagnostics": diagnostics,
            "errors": errors + list(web_fb.get("errors", [])),
        }


def _compute_pacific_trend(history_13: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute deterministic 3-month and 6-month Pacific ONI trajectory metrics."""
    latest = history_13[-1]
    oni_vals = [float(r["oni_anomaly_c"]) for r in history_13]
    oni_latest = oni_vals[-1]
    oni_3m_mean = round(sum(oni_vals[-3:]) / 3.0, 4)
    oni_6m_mean = round(sum(oni_vals[-6:]) / 6.0, 4)
    oni_3m_change = round(oni_latest - oni_vals[-4], 4)
    oni_6m_change = round(oni_latest - oni_vals[-7], 4)

    if oni_latest >= 0.5:
        phase = "El Nino"
    elif oni_latest <= -0.5:
        phase = "La Nina"
    else:
        phase = "Neutral"

    if oni_3m_change >= 0.25:
        direction = f"Warming / strengthening toward warmer Pacific SSTs ({oni_3m_change:+.2f} C over 3m)"
    elif oni_3m_change <= -0.25:
        direction = f"Cooling / shifting toward cooler Pacific SSTs ({oni_3m_change:+.2f} C over 3m)"
    else:
        direction = f"Steady Pacific SST anomaly ({oni_3m_change:+.2f} C over 3m)"

    return {
        "latest_month": latest["date"],
        "latest_oni_c": oni_latest,
        "latest_roni_c": float(latest["roni_anomaly_c"]),
        "latest_soi_3m": float(latest["soi_3month"]),
        "latest_observed_phase": phase,
        "oni_3m_mean_c": oni_3m_mean,
        "oni_6m_mean_c": oni_6m_mean,
        "oni_3m_change_c": oni_3m_change,
        "oni_6m_change_c": oni_6m_change,
        "trend_description": direction,
    }


def get_current_earth_enso_status() -> dict[str, Any]:
    """
    Unified live Earth/Pacific ENSO tool:
      - Exact current UTC & IST timestamps
      - Live NOAA numeric indices (with local_fallback only if all live numeric feeds fail)
      - Latest ONI / RONI / SOI and 3-6 month Pacific trend
      - Live NOAA CPC / web Pacific ENSO advisory status & summary
    """
    ts = _current_timestamps()
    live_errors: list[str] = []

    numeric_data = fetch_live_noaa_enso_data()
    if not numeric_data.get("ok"):
        live_errors = list(numeric_data.get("errors", []))
        numeric_diagnostics = numeric_data.get("diagnostics", {})
        numeric_data = fetch_local_fallback_enso()
        if not numeric_data.get("ok"):
            return {
                "ok": False,
                **ts,
                "live_fetch_errors": live_errors,
                "fallback_errors": numeric_data.get("errors", []),
                "numeric_diagnostics": numeric_diagnostics,
            }
    else:
        numeric_diagnostics = numeric_data.get("diagnostics", {})

    pacific_advisory = fetch_live_pacific_enso_status()
    pacific_observations = _compute_pacific_trend(numeric_data["history_13"])

    return {
        "ok": True,
        **ts,
        "data_source": numeric_data["source"],
        "sources_used": numeric_data.get("sources_used", {}),
        "live_fetch_errors": live_errors,
        "numeric_diagnostics": numeric_diagnostics,
        "latest_month": numeric_data["latest_month"],
        "predicted_target_month": numeric_data["predicted_target_month"],
        "row_count": numeric_data["row_count"],
        "history_13": numeric_data["history_13"],
        "pacific_observations": pacific_observations,
        "pacific_advisory": pacific_advisory,
    }


def search_live_enso_web(query: str = "ENSO diagnostic discussion") -> dict[str, Any]:
    """
    Fetch NOAA CPC's official ENSO Diagnostic Discussion (or web fallback),
    returning a clean ~2500-character excerpt for backward compatibility.
    """
    status = fetch_live_pacific_enso_status()
    if status.get("ok"):
        return {
            "ok": True,
            "source": status["source"],
            "url": (status.get("sources") or [ENSO_ADVISORY_URLS[0][1]])[0],
            "query": query,
            "advisory_date": status["advisory_date"],
            "alert_status": status["alert_status"],
            "excerpt": status["pacific_summary"],
        }
    return {
        "ok": False,
        "source": status.get("source", "unavailable"),
        "url": ENSO_ADVISORY_URLS[0][1],
        "query": query,
        "error": "; ".join(status.get("errors", [])),
    }


def predict_enso_from_history(history_13: list[dict[str, Any]] | str | dict[str, Any]) -> dict[str, Any]:
    """
    Validate a 13-month structured history, compute exact engineered features
    in the order specified by reports/artifacts/feature_columns.txt, and run
    reports/artifacts/ridge_1m.joblib.
    """
    try:
        parsed: Any = history_13
        if isinstance(parsed, str):
            parsed = json.loads(parsed)
        if isinstance(parsed, dict) and "history_13" in parsed:
            parsed = parsed["history_13"]
        if not isinstance(parsed, list) or len(parsed) != 13:
            actual = len(parsed) if isinstance(parsed, list) else type(parsed).__name__
            raise ValueError(
                f"history_13 must be a list of exactly 13 monthly dicts; got {actual}."
            )

        feature_order = _load_feature_order()
        prediction = predict_from_history(parsed, horizon=1)
        return {
            "ok": True,
            "prediction_date": prediction["prediction_date"],
            "target_month": prediction["target_month"],
            "predicted_oni_next_month": prediction["predicted_oni_next_month"],
            "predicted_phase": prediction["predicted_phase"],
            "model": prediction["model"],
            "horizon_months": prediction["horizon_months"],
            "engineered_feature_count": len(feature_order),
            "confidence_note": prediction["confidence_note"],
        }
    except Exception as exc:
        return {
            "ok": False,
            "error": str(exc),
        }


def retrieve_enso_evidence(query: str, top_k: int = 3) -> dict[str, Any]:
    """
    Retrieve top verified ENSO & Indian monsoon scientific facts via TF-IDF
    cosine similarity from genai/knowledge_base/enso_india_facts.md.
    """
    if KNOWLEDGE_FILE.exists():
        raw_md = KNOWLEDGE_FILE.read_text(encoding="utf-8")
        paragraphs = []
        for block in raw_md.split("\n\n"):
            stripped = block.strip()
            if not stripped or stripped.startswith("# "):
                continue
            if stripped.startswith("## ") and "\n" in stripped:
                heading, body = stripped.split("\n", maxsplit=1)
                body_clean = re.sub(r"\s+", " ", body.strip())
                cleaned = f"{heading.lstrip('# ').strip()}: {body_clean}"
            else:
                cleaned = re.sub(r"\s+", " ", stripped.lstrip("# ").strip())
            paragraphs.append(cleaned)
        source_label = str(KNOWLEDGE_FILE.relative_to(PROJECT_ROOT))
    else:
        paragraphs = list(INLINE_EVIDENCE_CORPUS)
        source_label = "inline_verified_corpus"

    if not paragraphs:
        paragraphs = list(INLINE_EVIDENCE_CORPUS)

    vectorizer = TfidfVectorizer(stop_words="english")
    matrix = vectorizer.fit_transform(paragraphs + [query])
    scores = cosine_similarity(matrix[-1], matrix[:-1]).flatten()
    ranked_indices = scores.argsort()[::-1][: max(1, min(top_k, len(paragraphs)))]

    snippets = [
        {
            "rank": rank + 1,
            "score": round(float(scores[idx]), 4),
            "text": paragraphs[idx],
        }
        for rank, idx in enumerate(ranked_indices)
    ]
    return {
        "ok": True,
        "source": source_label,
        "query": query,
        "snippets": snippets,
    }


# =============================================================================
# OPENAI / OPENROUTER TOOL SCHEMAS & SYSTEM PROMPT
# =============================================================================
TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_current_earth_enso_status",
            "description": (
                "Fetch exact current UTC/IST date & time, live NOAA numeric indices "
                "(history_13, with local CSV fallback only if live feeds fail), Pacific "
                "3-6 month ONI trend, and live NOAA CPC / web Pacific ENSO advisory status."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "fetch_live_noaa_enso_data",
            "description": (
                "Fetch live monthly ONI, RONI, and 3-month SOI indices from NOAA CPC/PSL "
                "and return the latest 13 consecutive aligned monthly rows (history_13)."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "fetch_live_pacific_enso_status",
            "description": (
                "Fetch current NOAA CPC ENSO Diagnostic Discussion advisory date, "
                "ENSO Alert System Status, and Pacific Ocean conditions summary (with "
                "web-search fallback if direct NOAA endpoints fail)."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "fetch_local_fallback_enso",
            "description": (
                "Fallback tool: load the latest 13 consecutive complete monthly rows from "
                "data/enso_cleaned.csv when fetch_live_noaa_enso_data fails."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "predict_enso_from_history",
            "description": (
                "Run the trained Ridge ML model on exactly 13 consecutive monthly dicts "
                "(oldest to newest) returned by get_current_earth_enso_status, "
                "fetch_live_noaa_enso_data, or fetch_local_fallback_enso."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "history_13": {
                        "type": "array",
                        "description": (
                            "Exactly 13 consecutive monthly records sorted oldest to newest."
                        ),
                        "minItems": 13,
                        "maxItems": 13,
                        "items": {
                            "type": "object",
                            "properties": {
                                "date": {"type": "string", "description": "YYYY-MM-01"},
                                "month": {"type": "integer", "minimum": 1, "maximum": 12},
                                "oni_anomaly_c": {"type": "number"},
                                "roni_anomaly_c": {"type": "number"},
                                "soi_3month": {"type": "number"},
                            },
                            "required": [
                                "month",
                                "oni_anomaly_c",
                                "roni_anomaly_c",
                                "soi_3month",
                            ],
                        },
                    }
                },
                "required": ["history_13"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "retrieve_enso_evidence",
            "description": (
                "Retrieve verified scientific facts about NOAA ONI thresholds, Indian "
                "monsoon & agriculture teleconnections, IOD modulation, and forecast caveats."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Scientific query (e.g., 'India monsoon IOD spring barrier').",
                    }
                },
                "required": ["query"],
            },
        },
    },
]

TOOL_REGISTRY = {
    "get_current_earth_enso_status": get_current_earth_enso_status,
    "fetch_live_noaa_enso_data": fetch_live_noaa_enso_data,
    "fetch_live_pacific_enso_status": fetch_live_pacific_enso_status,
    "fetch_local_fallback_enso": fetch_local_fallback_enso,
    "predict_enso_from_history": predict_enso_from_history,
    "search_live_enso_web": search_live_enso_web,
    "retrieve_enso_evidence": retrieve_enso_evidence,
}

SYSTEM_PROMPT = """You are a rigorous climate-ML assistant for a live ENSO (El Nino-Southern Oscillation) forecasting system.

STRICT RULES:
1. On EVERY run, call `get_current_earth_enso_status` FIRST (or call both `fetch_live_noaa_enso_data` + `fetch_live_pacific_enso_status`, falling back to `fetch_local_fallback_enso` only if live numeric retrieval fails).
2. NEVER invent, guess, or modify ONI, RONI, SOI, dates, or NOAA Alert System Status. Pass the exact tool-returned `history_13` array into `predict_enso_from_history`.
   Required schema per row (13 chronological rows oldest -> newest):
   `{"date": "YYYY-MM-01", "month": 1..12, "oni_anomaly_c": float, "roni_anomaly_c": float, "soi_3month": float}`.
3. Call `retrieve_enso_evidence` to ground your Indian monsoon & agricultural impact discussion.
4. Structure your final report clearly into these 5 sections:
   (0) **Report Metadata & Current Date**: exact report generation timestamp (`fetched_at_ist` / `fetched_at_utc`), `current_date`, latest observed month (`prediction_date`), forecast target month (`target_month`), and transparent provenance of both numeric data (`live_noaa` vs `local_fallback`) and advisory status (`live_noaa_advisory` vs `live_web_advisory` vs `unavailable`).
   (a) **Current Real-Time Pacific Ocean & Global El Niño Status**: NOAA Alert System Status (`alert_status`), advisory issue date (`advisory_date`), latest observed ONI / RONI / SOI, 3-6 month Pacific ONI trajectory, and live Pacific Ocean diagnostic summary.
   (b) **ML Model Forecast (Next Month)**: Ridge predicted ONI (°C), derived ENSO phase, origin -> target month, and verified metrics (Validation MAE 0.0783 °C / R² 0.9814; Test MAE 0.0939 °C / R² 0.9827).
   (c) **India Monsoon & Agricultural Impact Context**: grounded historical associations for Indian summer monsoon rainfall and agriculture using retrieved evidence.
   (d) **Uncertainties & Caveats**: boreal spring predictability barrier (March-May), Indian Ocean Dipole (IOD) & MJO modulation, recent decadal weakening, and statistical non-determinism.
5. NEVER claim deterministic impacts (never write "El Nino will cause drought"); use hedged scientific phrasing ("historically associated with", "may increase the likelihood of").
"""


# =============================================================================
# DETERMINISTIC FALLBACK & AGENT LOOP
# =============================================================================
def _format_deterministic_summary(payload: dict[str, Any]) -> str:
    """Build a clear, scientifically hedged summary without requiring an LLM."""
    pred = payload["prediction"]
    obs = payload.get("pacific_observations", {})
    adv = payload.get("pacific_advisory", {})
    ev_lines = "\n".join(
        f"  - {item['text']}" for item in payload.get("evidence", {}).get("snippets", [])
    )
    adv_summary = adv.get("pacific_summary") or "Live Pacific advisory summary unavailable."
    return (
        f"ENSO 1-Month ML Forecast (Deterministic Pipeline)\n"
        f"(0) Report Metadata & Current Date: generated={payload['report_timestamp_display']} | "
        f"current_date={payload['current_date']} | numeric_source={payload['data_source']} | "
        f"advisory_source={adv.get('source', 'unavailable')} | "
        f"latest_observed={payload['latest_month']} -> target={pred['target_month']}\n"
        f"(a) Current Pacific Ocean & Global El Nino Status: "
        f"Alert Status={adv.get('alert_status', 'Unavailable')} "
        f"(Advisory Date: {adv.get('advisory_date', 'Unknown')}) | "
        f"Latest ONI={obs.get('latest_oni_c')} C, RONI={obs.get('latest_roni_c')} C, "
        f"SOI_3m={obs.get('latest_soi_3m')} | Trend: {obs.get('trend_description')}\n"
        f"    Pacific Summary: {adv_summary[:700]}\n"
        f"(b) ML Model Forecast: model={pred['model']} ({pred['engineered_feature_count']} features, "
        f"1-month horizon) -> predicted_oni_next_month={pred['predicted_oni_next_month']:+.4f} C "
        f"| predicted_phase={pred['predicted_phase']} "
        f"[Test MAE=0.0939 C, Test R2=0.9827; Val MAE=0.0783 C]\n"
        f"(c) India Monsoon & Agricultural Context:\n{ev_lines}\n"
        f"(d) Uncertainties & Caveats: {pred['confidence_note']} ENSO relationships with Indian "
        f"monsoon rainfall are non-deterministic and may be modulated by the Indian Ocean Dipole (IOD)."
    )


def run_python_orchestrated_fallback(include_web_context: bool = True) -> dict[str, Any]:
    """
    Deterministic Python pipeline executing:
      get_current_earth_enso_status() -> predict_enso_from_history() -> retrieve_enso_evidence()
    Guaranteed to return structured JSON with live timestamps and diagnostics.
    """
    if include_web_context:
        earth_status = get_current_earth_enso_status()
    else:
        ts = _current_timestamps()
        live_errors: list[str] = []
        data = fetch_live_noaa_enso_data()
        diag = data.get("diagnostics", {})
        if not data.get("ok"):
            live_errors = list(data.get("errors", []))
            data = fetch_local_fallback_enso()
        if not data.get("ok"):
            return {
                "ok": False,
                "mode": "deterministic_fallback",
                **ts,
                "live_fetch_errors": live_errors,
                "fallback_errors": data.get("errors", []),
            }
        earth_status = {
            "ok": True,
            **ts,
            "data_source": data["source"],
            "sources_used": data.get("sources_used", {}),
            "live_fetch_errors": live_errors,
            "numeric_diagnostics": diag,
            "latest_month": data["latest_month"],
            "predicted_target_month": data["predicted_target_month"],
            "history_13": data["history_13"],
            "pacific_observations": _compute_pacific_trend(data["history_13"]),
            "pacific_advisory": {"ok": False, "source": "skipped", "errors": []},
        }

    if not earth_status.get("ok"):
        return {
            "ok": False,
            "mode": "deterministic_fallback",
            **{k: earth_status.get(k) for k in ("fetched_at_utc", "fetched_at_ist", "report_timestamp_display", "current_date")},
            "live_fetch_errors": earth_status.get("live_fetch_errors", []),
            "fallback_errors": earth_status.get("fallback_errors", []),
            "numeric_diagnostics": earth_status.get("numeric_diagnostics", {}),
        }

    prediction = predict_enso_from_history(earth_status["history_13"])
    if not prediction.get("ok"):
        return {
            "ok": False,
            "mode": "deterministic_fallback",
            "data_source": earth_status["data_source"],
            "live_fetch_errors": earth_status.get("live_fetch_errors", []),
            "prediction_error": prediction.get("error"),
        }

    evidence = retrieve_enso_evidence(
        f"{prediction['predicted_phase']} India summer monsoon agriculture IOD spring predictability barrier"
    )

    payload: dict[str, Any] = {
        "ok": True,
        "mode": "deterministic_fallback",
        "fetched_at_utc": earth_status["fetched_at_utc"],
        "fetched_at_ist": earth_status["fetched_at_ist"],
        "report_timestamp_display": earth_status["report_timestamp_display"],
        "current_date": earth_status["current_date"],
        "data_source": earth_status["data_source"],
        "sources_used": earth_status.get("sources_used", {}),
        "live_fetch_errors": earth_status.get("live_fetch_errors", []),
        "numeric_diagnostics": earth_status.get("numeric_diagnostics", {}),
        "latest_month": earth_status["latest_month"],
        "predicted_target_month": prediction["target_month"],
        "history_13": earth_status["history_13"],
        "pacific_observations": earth_status["pacific_observations"],
        "pacific_advisory": earth_status["pacific_advisory"],
        "prediction": prediction,
        "evidence": evidence,
    }
    payload["summary"] = _format_deterministic_summary(payload)
    return payload


def _explain_with_llm_text_only(
    client: OpenAI, model: str, user_query: str, structured_payload: dict[str, Any]
) -> str:
    """Ask the LLM to write a grounded explanation from verified tool JSON only."""
    adv = structured_payload.get("pacific_advisory") or {}
    safe_context = {
        "report_timestamp_display": structured_payload.get("report_timestamp_display"),
        "current_date": structured_payload.get("current_date"),
        "data_source": structured_payload.get("data_source"),
        "latest_month": structured_payload.get("latest_month"),
        "pacific_observations": structured_payload.get("pacific_observations"),
        "pacific_advisory": {
            "source": adv.get("source"),
            "advisory_date": adv.get("advisory_date"),
            "alert_status": adv.get("alert_status"),
            "pacific_summary": (adv.get("pacific_summary") or "")[:1400],
        },
        "history_13": structured_payload.get("history_13"),
        "prediction": structured_payload.get("prediction"),
        "evidence": structured_payload.get("evidence"),
    }
    resp = client.chat.completions.create(
        model=model,
        temperature=0.2,
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a climate-ML assistant. Explain ONLY the verified JSON data "
                    "provided below. Do not invent or alter any numerical value or advisory "
                    "status. Include sections: (0) Report Metadata & Current Date, "
                    "(a) Current Real-Time Pacific Ocean & Global El Nino Status, "
                    "(b) ML Model Forecast (Next Month), (c) India Monsoon & Agricultural "
                    "Context, and (d) Uncertainties & Caveats (spring barrier, IOD, "
                    "decadal weakening, non-determinism)."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"User question: {user_query}\n\n"
                    f"Verified tool output JSON:\n{json.dumps(safe_context, indent=2)}"
                ),
            },
        ],
    )
    return (resp.choices[0].message.content or "").strip()


def run_realtime_enso_agent(
    user_query: str = (
        "Capture the current date and live Pacific/global ENSO status, predict next month's "
        "ONI and ENSO phase using the Ridge ML model, and explain implications and caveats for India."
    ),
    max_rounds: int = 8,
    verbose: bool = True,
) -> dict[str, Any]:
    """
    Run the OpenRouter tool-calling loop with the configured model.
    Safely falls back to deterministic Python orchestration if OpenRouter or tool
    calling fails or if the model skips required tool calls.
    """
    cfg = _get_openrouter_config()
    if not _has_valid_api_key(cfg["api_key"]):
        if verbose:
            print(
                "[INFO] OPENROUTER_API_KEY not configured in .env; "
                "running deterministic Python fallback pipeline."
            )
        return run_python_orchestrated_fallback()

    client = get_openrouter_client()
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user_query},
    ]

    tool_trace: list[dict[str, Any]] = []
    captured_earth_status: dict[str, Any] | None = None
    captured_data: dict[str, Any] | None = None
    captured_advisory: dict[str, Any] | None = None
    captured_prediction: dict[str, Any] | None = None
    tool_loop_error: str | None = None

    try:
        for round_idx in range(1, max_rounds + 1):
            resp = client.chat.completions.create(
                model=cfg["model"],
                messages=messages,
                tools=TOOLS,
                tool_choice="auto",
                temperature=0.2,
            )
            msg = resp.choices[0].message
            tool_calls = getattr(msg, "tool_calls", None) or []

            assistant_record: dict[str, Any] = {
                "role": "assistant",
                "content": msg.content or "",
            }
            if tool_calls:
                assistant_record["tool_calls"] = [
                    {
                        "id": tc.id,
                        "type": tc.type,
                        "function": {
                            "name": tc.function.name,
                            "arguments": tc.function.arguments,
                        },
                    }
                    for tc in tool_calls
                ]
            messages.append(assistant_record)

            if not tool_calls:
                final_text = (msg.content or "").strip()
                has_numeric = bool(
                    (captured_earth_status and captured_earth_status.get("ok"))
                    or (captured_data and captured_data.get("ok"))
                )
                if has_numeric and captured_prediction and captured_prediction.get("ok") and final_text:
                    if captured_earth_status and captured_earth_status.get("ok"):
                        ts_info = {
                            "fetched_at_utc": captured_earth_status["fetched_at_utc"],
                            "fetched_at_ist": captured_earth_status["fetched_at_ist"],
                            "report_timestamp_display": captured_earth_status[
                                "report_timestamp_display"
                            ],
                            "current_date": captured_earth_status["current_date"],
                        }
                        data_source = captured_earth_status["data_source"]
                        sources_used = captured_earth_status.get("sources_used", {})
                        live_errors = captured_earth_status.get("live_fetch_errors", [])
                        num_diag = captured_earth_status.get("numeric_diagnostics", {})
                        latest_month = captured_earth_status["latest_month"]
                        history_13 = captured_earth_status["history_13"]
                        pac_obs = captured_earth_status["pacific_observations"]
                        pac_adv = captured_earth_status["pacific_advisory"]
                    else:
                        ts_info = _current_timestamps()
                        assert captured_data is not None
                        data_source = captured_data.get("source", "unknown")
                        sources_used = captured_data.get("sources_used", {})
                        live_errors = captured_data.get("errors", [])
                        num_diag = captured_data.get("diagnostics", {})
                        latest_month = captured_data.get("latest_month")
                        history_13 = captured_data["history_13"]
                        pac_obs = _compute_pacific_trend(history_13)
                        pac_adv = captured_advisory or fetch_live_pacific_enso_status()

                    return {
                        "ok": True,
                        "mode": "llm_tool_calling",
                        "model_llm": cfg["model"],
                        **ts_info,
                        "data_source": data_source,
                        "sources_used": sources_used,
                        "live_fetch_errors": live_errors,
                        "numeric_diagnostics": num_diag,
                        "latest_month": latest_month,
                        "predicted_target_month": captured_prediction["target_month"],
                        "history_13": history_13,
                        "pacific_observations": pac_obs,
                        "pacific_advisory": pac_adv,
                        "prediction": captured_prediction,
                        "tool_trace": tool_trace,
                        "answer": final_text,
                    }

                tool_loop_error = (
                    "LLM finished without a verified data fetch + ML prediction tool call."
                )
                if verbose:
                    print(f"[WARN] {tool_loop_error} Executing deterministic fallback.")
                break

            for tc in tool_calls:
                fn_name = tc.function.name
                raw_args = tc.function.arguments or "{}"
                try:
                    kwargs = json.loads(raw_args) if raw_args.strip() else {}
                    if not isinstance(kwargs, dict):
                        kwargs = {}
                except json.JSONDecodeError:
                    kwargs = {}

                fn = TOOL_REGISTRY.get(fn_name)
                if fn is None:
                    result: dict[str, Any] = {
                        "ok": False,
                        "error": f"Unknown tool: {fn_name}",
                    }
                else:
                    try:
                        result = fn(**kwargs)
                    except Exception as exc:
                        result = {"ok": False, "error": str(exc)}

                status_str = "OK" if result.get("ok") else "FAIL"
                if verbose:
                    print(f"[Round {round_idx}] Tool -> {fn_name} [{status_str}]")

                tool_trace.append({"round": round_idx, "tool": fn_name, "ok": bool(result.get("ok"))})
                if fn_name == "get_current_earth_enso_status" and result.get("ok"):
                    captured_earth_status = result
                if fn_name in ("fetch_live_noaa_enso_data", "fetch_local_fallback_enso") and result.get("ok"):
                    captured_data = result
                if fn_name == "fetch_live_pacific_enso_status":
                    captured_advisory = result
                if fn_name == "predict_enso_from_history" and result.get("ok"):
                    captured_prediction = result

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.id,
                        "name": fn_name,
                        "content": json.dumps(result, default=str),
                    }
                )
        else:
            tool_loop_error = f"Exceeded max_rounds={max_rounds} before final answer."
    except Exception as exc:
        tool_loop_error = str(exc)
        if verbose:
            print(f"[WARN] OpenRouter tool-calling loop failed ({exc}); running fallback.")

    fallback_result = run_python_orchestrated_fallback()
    if tool_loop_error:
        fallback_result["llm_tool_error"] = tool_loop_error
    if tool_trace:
        fallback_result["tool_trace"] = tool_trace
    if fallback_result.get("ok"):
        try:
            explanation = _explain_with_llm_text_only(
                client, cfg["model"], user_query, fallback_result
            )
            if explanation:
                fallback_result["answer"] = explanation
                fallback_result["mode"] = "deterministic_ml_plus_llm_explanation"
                fallback_result["model_llm"] = cfg["model"]
            else:
                fallback_result["answer"] = fallback_result["summary"]
        except Exception as exc:
            fallback_result["llm_explanation_error"] = str(exc)
            fallback_result["answer"] = fallback_result["summary"]
    return fallback_result


def _main() -> None:
    parser = argparse.ArgumentParser(
        description="Real-time ENSO ML prediction with live Pacific status and OpenRouter LLM."
    )
    parser.add_argument(
        "--query",
        default=(
            "Capture the current date and live Pacific/global ENSO status, predict next month's "
            "ONI and phase with the Ridge ML model, and explain India monsoon implications and caveats."
        ),
        help="Prompt for the ENSO assistant.",
    )
    parser.add_argument(
        "--fallback-only",
        action="store_true",
        help="Run the deterministic Python pipeline without calling OpenRouter.",
    )
    args = parser.parse_args()

    print("=" * 72)
    print("REAL-TIME ENSO ML + LLM PIPELINE")
    print("=" * 72)

    if args.fallback_only:
        res = run_python_orchestrated_fallback()
    else:
        res = run_realtime_enso_agent(user_query=args.query, verbose=True)

    print("\n" + "-" * 72)
    print(f"Generated   : {res.get('report_timestamp_display')}")
    print(f"Mode        : {res.get('mode')}")
    print(f"Data source : {res.get('data_source')}")
    adv = res.get("pacific_advisory") or {}
    print(
        f"Pacific Adv : {adv.get('alert_status', 'N/A')} "
        f"(source={adv.get('source', 'N/A')}, date={adv.get('advisory_date', 'N/A')})"
    )
    pred = res.get("prediction") or {}
    if pred:
        print(f"Origin date : {pred.get('prediction_date')}")
        print(f"Target month: {pred.get('target_month')}")
        print(f"Pred ONI    : {pred.get('predicted_oni_next_month')} C")
        print(f"Pred phase  : {pred.get('predicted_phase')}")
    print("-" * 72)
    print(res.get("answer") or res.get("summary") or json.dumps(res, indent=2))


if __name__ == "__main__":
    _main()
