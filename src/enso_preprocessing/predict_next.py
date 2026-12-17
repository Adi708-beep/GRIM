"""
================================================================================
FINAL YEAR PROJECT — ENSO INFERENCE (predict next month's ONI)
================================================================================
Location: src/enso_preprocessing/predict_next.py

Purpose : Load the saved Ridge model, accept raw monthly history
          (minimum 13 consecutive months), build the 24 features from
          reports/artifacts/feature_columns.txt internally, and return the
          predicted ONI + derived ENSO phase for the next month.

Input the caller supplies (RAW only — no engineering required):
    - Last 13 consecutive months of:
          oni_anomaly_c, roni_anomaly_c, soi_3month
    - Calendar month (1-12) for each row
    - (Optional) date / year for clarity / chronological sorting

Output:
    {
        "prediction_date":         "YYYY-MM-DD",  # latest observed month t
        "target_month":            "YYYY-MM-DD",  # forecasted month t + 1
        "predicted_oni_next_month": float,
        "predicted_phase":         "El Nino" | "La Nina" | "Neutral",
        "model":                   "Ridge",
        "horizon_months":          1,
        "confidence_note":         str   (scientific caveat)
    }

Used by:
    - Real-time LLM tool pipeline (realtime_enso_llm.py)
    - Streamlit app               (app.py)
================================================================================
"""
from pathlib import Path
from typing import Union
import joblib
import numpy as np
import pandas as pd

# =============================================================================
# CONFIGURATION — must match training exactly
# =============================================================================
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_DIR     = PROJECT_ROOT / "data"
ARTIFACT_DIR = PROJECT_ROOT / "reports" / "artifacts"

MODEL_PATH   = ARTIFACT_DIR / "ridge_1m.joblib"
FEATURES_TXT = ARTIFACT_DIR / "feature_columns.txt"

LAGS         = [1, 2, 3, 6, 12]
ROLL_WINDOWS = [3, 6]
ONI_THRESHOLD = 0.5

# Fallback feature order if feature_columns.txt is missing.
DEFAULT_FEATURE_COLS = (
    ["oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    + [f"oni_lag_{k}"  for k in LAGS]
    + [f"roni_lag_{k}" for k in LAGS]
    + [f"soi_lag_{k}"  for k in LAGS]
    + [f"oni_rolling_mean_{w}" for w in ROLL_WINDOWS]
    + [f"oni_rolling_std_{w}"  for w in ROLL_WINDOWS]
    + ["month_sin", "month_cos"]
)


# =============================================================================
# HELPERS
# =============================================================================
def _load_feature_order() -> list:
    """Load feature order from saved artifact; fall back to default."""
    if FEATURES_TXT.exists():
        return [line.strip() for line in
                FEATURES_TXT.read_text().splitlines() if line.strip()]
    return DEFAULT_FEATURE_COLS


def _phase_from_oni(oni: float) -> str:
    """Apply NOAA ONI threshold rule: >= +0.5 El Nino, <= -0.5 La Nina."""
    if oni >= ONI_THRESHOLD:
        return "El Nino"
    if oni <= -ONI_THRESHOLD:
        return "La Nina"
    return "Neutral"


def _load_model():
    """Load the trained Ridge model from disk."""
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model not found: {MODEL_PATH}\n"
            "Run src/enso_preprocessing/finalize_model.py first."
        )
    return joblib.load(MODEL_PATH)


def _prepare_history_frame(history: Union[pd.DataFrame, list[dict]]) -> pd.DataFrame:
    """Validate, coerce, sort (when dated), and extract the last 13 consecutive months."""
    df = pd.DataFrame(history) if not isinstance(history, pd.DataFrame) else history.copy()
    required_cols = ["month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    missing = [c for c in required_cols if c not in df.columns]
    if missing:
        raise ValueError(f"history is missing required columns: {missing}")

    if "date" in df.columns and df["date"].notna().any():
        df["date"] = pd.to_datetime(df["date"], errors="coerce")
        if df["date"].isna().any():
            raise ValueError("history column 'date' contains unparseable dates.")
        df = df.sort_values("date").drop_duplicates(subset=["date"], keep="last")
        # Derive month cleanly if missing, though month is required
    elif "year" in df.columns and df["year"].notna().all():
        df["year"] = pd.to_numeric(df["year"], errors="coerce")
        df["month"] = pd.to_numeric(df["month"], errors="coerce")
        if df["year"].isna().any() or df["month"].isna().any():
            raise ValueError("history 'year'/'month' contains non-numeric values.")
        df = df.sort_values(["year", "month"]).drop_duplicates(
            subset=["year", "month"], keep="last"
        )

    for col in required_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    h = df.tail(13).reset_index(drop=True).copy()
    if len(h) < 13:
        raise ValueError(
            f"Need at least 13 consecutive monthly rows; got {len(h)}."
        )

    for c in required_cols:
        if h[c].isna().any():
            raise ValueError(
                f"history column '{c}' contains NaN in the last 13 rows."
            )

    if not h["month"].between(1, 12).all() or (h["month"] % 1 != 0).any():
        raise ValueError("history column 'month' must contain integers in 1..12.")
    h["month"] = h["month"].astype(int)

    # Enforce strict monthly continuity so lag_k always means exact t-k months
    if "date" in h.columns and h["date"].notna().all():
        ym = h["date"].dt.year * 12 + h["date"].dt.month
        if not (ym.diff().dropna() == 1).all():
            raise ValueError(
                "history rows must be 13 consecutive calendar months with no gaps."
            )
    elif "year" in h.columns and h["year"].notna().all():
        ym = h["year"].astype(int) * 12 + h["month"]
        if not (ym.diff().dropna() == 1).all():
            raise ValueError(
                "history rows must be 13 consecutive year/month steps with no gaps."
            )
    else:
        diffs = (h["month"].diff().dropna() % 12)
        if not (diffs == 1).all():
            raise ValueError(
                "history month sequence is not consecutive (+1 month per row)."
            )

    return h


def build_features_from_history(history: Union[pd.DataFrame, list[dict]]) -> tuple[dict, pd.DataFrame]:
    """Compute the exact engineered feature dict in training order from 13 raw rows."""
    h = _prepare_history_frame(history)
    latest = h.iloc[-1]

    feats = {
        "oni_anomaly_c": float(latest["oni_anomaly_c"]),
        "roni_anomaly_c": float(latest["roni_anomaly_c"]),
        "soi_3month": float(latest["soi_3month"]),
    }

    for k in LAGS:
        feats[f"oni_lag_{k}"] = float(h["oni_anomaly_c"].iloc[-1 - k])
        feats[f"roni_lag_{k}"] = float(h["roni_anomaly_c"].iloc[-1 - k])
        feats[f"soi_lag_{k}"] = float(h["soi_3month"].iloc[-1 - k])

    for w in ROLL_WINDOWS:
        tail = h["oni_anomaly_c"].iloc[-w:]
        feats[f"oni_rolling_mean_{w}"] = float(tail.mean())
        feats[f"oni_rolling_std_{w}"] = float(tail.std(ddof=1))

    m = int(latest["month"])
    feats["month_sin"] = float(np.sin(2 * np.pi * m / 12.0))
    feats["month_cos"] = float(np.cos(2 * np.pi * m / 12.0))

    return feats, h


# =============================================================================
# CORE PREDICTION FUNCTION (call this from the app / GenAI layer)
# =============================================================================
def predict_from_history(history: Union[pd.DataFrame, list[dict]],
                         horizon: int = 1) -> dict:
    """
    Predict next-month ONI from the last 13 months of raw data.

    Parameters
    ----------
    history : pd.DataFrame | list[dict]
        Chronologically sorted (oldest → newest), **at least 13 rows**.
        Required columns:
            - month          (int, 1-12)
            - oni_anomaly_c  (float, °C)
            - roni_anomaly_c (float, °C)
            - soi_3month     (float)
        Optional:
            - date           (datetime-like) — included in output for clarity
            - year           (int) — used if date is omitted

        The **last row** is treated as the prediction origin date t.

    horizon : int
        Currently only 1 (one-month-ahead) is implemented.
        (A 3-month model can be added later by pointing to ridge_3m.joblib.)

    Returns
    -------
    dict with keys:
        prediction_date, target_month, predicted_oni_next_month,
        predicted_phase, model, horizon_months, confidence_note
    """
    if horizon != 1:
        raise NotImplementedError(
            "Only the 1-month-ahead model is saved so far. "
            "Add a 3-month model (ridge_3m.joblib) to enable horizon=3."
        )

    feats, h = build_features_from_history(history)
    latest = h.iloc[-1]
    model = _load_model()
    feature_order = _load_feature_order()

    missing_feats = [c for c in feature_order if c not in feats]
    if missing_feats:
        raise ValueError(f"Missing engineered features: {missing_feats}")

    # ---- Assemble the feature vector in the saved column order -----------
    X = np.array([[feats[c] for c in feature_order]], dtype=float)

    # ---- Predict ---------------------------------------------------------
    pred_oni = float(model.predict(X)[0])
    phase = _phase_from_oni(pred_oni)

    # ---- Date strings ----------------------------------------------------
    m = int(latest["month"])
    if "date" in latest and pd.notna(latest["date"]):
        origin_dt = pd.to_datetime(latest["date"])
        pred_date = origin_dt.date().isoformat()
        target_month = (origin_dt + pd.DateOffset(months=1)).date().isoformat()
    elif "year" in latest and pd.notna(latest["year"]):
        origin_dt = pd.Timestamp(year=int(latest["year"]), month=m, day=1)
        pred_date = origin_dt.date().isoformat()
        target_month = (origin_dt + pd.DateOffset(months=1)).date().isoformat()
    else:
        pred_date = f"month-{m:02d}"
        next_m = (m % 12) + 1
        target_month = f"month-{next_m:02d}"

    return {
        "prediction_date":          pred_date,
        "target_month":             target_month,
        "predicted_oni_next_month": round(pred_oni, 4),
        "predicted_phase":          phase,
        "model":                    "Ridge",
        "horizon_months":           1,
        "confidence_note": (
            "Statistical forecast of the ONI anomaly 1 month ahead. "
            "This is not a deterministic forecast of specific impacts. "
            "Forecast skill is lower in boreal spring (March-May)."
        ),
    }


# =============================================================================
# CONVENIENCE: predict from the latest complete rows in the CSV
# =============================================================================
def predict_from_dataset(csv_path: Path | None = None) -> dict:
    """
    Convenience wrapper for the Streamlit app / demo.
    Reads complete observations from data/enso_cleaned.csv (by default) so the
    1-month forecast targets the next truly unknown month, not a target-shifted CSV.
    """
    if csv_path is None:
        csv_path = DATA_DIR / "enso_cleaned.csv"

    df = pd.read_csv(csv_path)
    if "date" not in df.columns and {"year", "month"}.issubset(df.columns):
        df["date"] = pd.to_datetime(
            dict(year=df["year"], month=df["month"], day=1), errors="coerce"
        )
    elif "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce")

    essential = ["month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    for col in essential:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.dropna(subset=essential).copy()
    if "date" in df.columns:
        df = df[df["date"].notna()].sort_values("date").drop_duplicates(
            subset=["date"], keep="first"
        ).reset_index(drop=True)
        cols = ["date", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    else:
        cols = essential

    hist = df[cols].tail(13)
    return predict_from_history(hist)


# =============================================================================
# DEMO — run this file directly to see it in action
# =============================================================================
if __name__ == "__main__":
    print("=" * 72)
    print("ENSO INFERENCE — predict next month's ONI from latest cleaned data")
    print("=" * 72)

    result = predict_from_dataset()
    for k, v in result.items():
        print(f"  {k:<26}: {v}")

    print("\n" + "-" * 72)
    print("Test: predict from custom 13-month history (simulating user input)")
    print("-" * 72)

    df_full = pd.read_csv(DATA_DIR / "enso_cleaned.csv")
    for col in ["month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]:
        df_full[col] = pd.to_numeric(df_full[col], errors="coerce")
    sample = (
        df_full.dropna(subset=["month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"])
        [["date", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]]
        .tail(13)
        .copy()
    )
    result2 = predict_from_history(sample)
    for k, v in result2.items():
        print(f"  {k:<26}: {v}")