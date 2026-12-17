"""ML inference & verified report-metrics service for GRIM."""

from __future__ import annotations

from pathlib import Path
import sys
from typing import Any

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = PROJECT_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from enso_preprocessing.predict_next import (  # noqa: E402
    _load_feature_order,
    build_features_from_history,
    predict_from_history,
)

DATA_DIR = PROJECT_ROOT / "data"
REPORTS_DIR = PROJECT_ROOT / "reports"
ARTIFACTS_DIR = REPORTS_DIR / "artifacts"
CLEANED_CSV = DATA_DIR / "enso_cleaned.csv"

HISTORICAL_PRESETS = [
    {
        "label": "1997-98 Super El Nino Onset",
        "origin_date": "1997-05-01",
        "tag": "El Nino",
        "note": "Rapid spring-summer warming before the historic 1997-98 El Nino peak.",
    },
    {
        "label": "2010-11 Strong La Nina Onset",
        "origin_date": "2010-06-01",
        "tag": "La Nina",
        "note": "Sharp transition from 2009-10 El Nino into deep La Nina.",
    },
    {
        "label": "2015-16 Super El Nino Build-up",
        "origin_date": "2015-04-01",
        "tag": "El Nino",
        "note": "Strong equatorial Pacific warming entering boreal summer 2015.",
    },
    {
        "label": "2023-24 El Nino Onset",
        "origin_date": "2023-05-01",
        "tag": "El Nino",
        "note": "Post-triple-dip La Nina shift into the 2023-24 El Nino.",
    },
]


def load_cleaned_dataframe() -> pd.DataFrame:
    """Load complete valid monthly observations from data/enso_cleaned.csv (read-only)."""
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
    df["year"] = df["year"].astype(int)
    df["month"] = df["month"].astype(int)
    return df


def predict_with_features(history_rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Run Ridge inference via predict_next and return ordered engineered features."""
    feature_order = _load_feature_order()
    feats, prepared_df = build_features_from_history(history_rows)
    prediction = predict_from_history(prepared_df, horizon=1)
    ordered_features = [
        {"name": name, "value": round(float(feats[name]), 6)}
        for name in feature_order
    ]
    return {
        "prediction": {
            **prediction,
            "engineered_feature_count": len(feature_order),
        },
        "engineered_features": ordered_features,
    }


def _read_csv_records(filename: str) -> list[dict[str, Any]]:
    """Read a reports CSV cleanly into JSON-safe dicts."""
    path = REPORTS_DIR / filename
    if not path.exists():
        return []
    df = pd.read_csv(path)
    return df.to_dict(orient="records")


def get_verified_benchmarks() -> dict[str, Any]:
    """Return verified validation, test, seasonal, phase, and strength benchmarks."""
    chosen_model_path = ARTIFACTS_DIR / "chosen_model.txt"
    chosen_model = (
        chosen_model_path.read_text(encoding="utf-8").strip()
        if chosen_model_path.exists()
        else "Ridge"
    )
    feature_order = _load_feature_order()
    val_comp = _read_csv_records("model_comparison_v1.csv")
    test_comp = _read_csv_records("model_comparison_test_v1.csv")
    by_month = _read_csv_records("eval_by_month_v1.csv")
    by_phase = _read_csv_records("eval_by_phase_v1.csv")
    by_strength = _read_csv_records("eval_by_strength_v1.csv")

    return {
        "chosen_model": chosen_model,
        "feature_count": len(feature_order),
        "feature_order": feature_order,
        "validation_leaderboard": val_comp,
        "test_metrics": test_comp[0] if test_comp else {},
        "eval_by_month": by_month,
        "eval_by_phase": by_phase,
        "eval_by_strength": by_strength,
    }


def get_replay_catalog() -> dict[str, Any]:
    """Return classic ENSO replay presets and all valid forecast origin dates."""
    df = load_cleaned_dataframe()
    valid_dates = df.iloc[12:]["date"].dt.strftime("%Y-%m-%d").tolist()
    presets = [p for p in HISTORICAL_PRESETS if p["origin_date"] in valid_dates]
    return {
        "presets": presets,
        "valid_origin_dates": valid_dates,
        "min_date": valid_dates[0] if valid_dates else None,
        "max_date": valid_dates[-1] if valid_dates else None,
    }


def run_historical_replay(origin_date: str) -> dict[str, Any]:
    """Replay a 13-month window ending at origin_date and compare with actual next ONI."""
    df = load_cleaned_dataframe()
    target_ts = pd.Timestamp(origin_date)
    matches = df.index[df["date"] == target_ts].tolist()
    if not matches:
        raise ValueError(f"Origin date '{origin_date}' not found in enso_cleaned.csv.")
    idx = matches[0]
    if idx < 12:
        raise ValueError("Selected origin date does not have 13 consecutive prior months.")

    hist_df = df.iloc[idx - 12 : idx + 1][
        ["date", "year", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    ].copy()
    hist_df["date"] = hist_df["date"].dt.strftime("%Y-%m-%d")
    hist_records = hist_df.to_dict(orient="records")

    inference = predict_with_features(hist_records)
    pred = inference["prediction"]

    actual_next_oni = None
    actual_next_phase = None
    abs_error = None
    if idx + 1 < len(df):
        actual_next_oni = round(float(df.iloc[idx + 1]["oni_anomaly_c"]), 4)
        if actual_next_oni >= 0.5:
            actual_next_phase = "El Nino"
        elif actual_next_oni <= -0.5:
            actual_next_phase = "La Nina"
        else:
            actual_next_phase = "Neutral"
        abs_error = round(abs(pred["predicted_oni_next_month"] - actual_next_oni), 4)

    return {
        "ok": True,
        "mode": "historical_replay",
        "origin_date": origin_date,
        "history_13": hist_records,
        "prediction": pred,
        "engineered_features": inference["engineered_features"],
        "actual_next_oni": actual_next_oni,
        "actual_next_phase": actual_next_phase,
        "absolute_error_c": abs_error,
    }


def get_peak_anomaly_stream() -> list[dict[str, Any]]:
    """
    Extract real historical ENSO peak episodes from data/enso_cleaned.csv
    aligned across a 13-month episode window (-6m to +6m around episode peak)
    for Panel L4 Peak Anomaly Stream visualization.
    """
    df = load_cleaned_dataframe()
    episodes = [
        {"id": "1997-98", "label": "1997-98 El Nino", "peak_date": "1997-11-01"},
        {"id": "2010-11", "label": "2010-11 La Nina", "peak_date": "2010-10-01"},
        {"id": "2015-16", "label": "2015-16 El Nino", "peak_date": "2015-11-01"},
        {"id": "2023-24", "label": "2023-24 El Nino", "peak_date": "2023-12-01"},
    ]
    out: list[dict[str, Any]] = []
    for ep in episodes:
        ts = pd.Timestamp(ep["peak_date"])
        matches = df.index[df["date"] == ts].tolist()
        if not matches:
            continue
        idx = matches[0]
        lo = max(0, idx - 6)
        hi = min(len(df), idx + 7)
        sl = df.iloc[lo:hi]
        out.append(
            {
                "id": ep["id"],
                "label": ep["label"],
                "points": [
                    {
                        "offset": int(i - idx),
                        "date": row["date"].strftime("%Y-%m"),
                        "oni": round(float(row["oni_anomaly_c"]), 2),
                    }
                    for i, (_, row) in enumerate(sl.iterrows(), start=lo)
                ],
            }
        )
    return out


def get_monthly_impact_matrix(latest_history: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """
    Return the most recent 35 monthly ENSO anomaly observations (5 rows x 7 cols)
    for Panel R4 Monthly Impact Matrix dot grid.
    """
    df = load_cleaned_dataframe()[["date", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]].copy()
    df["date"] = df["date"].dt.strftime("%Y-%m-%d")
    if latest_history:
        df_live = pd.DataFrame(latest_history)[["date", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"]]
        df = (
            pd.concat([df, df_live], ignore_index=True)
            .drop_duplicates(subset=["date"], keep="last")
            .sort_values("date")
            .reset_index(drop=True)
        )
    tail35 = df.tail(35).reset_index(drop=True)
    return [
        {
            "index": i,
            "date": row["date"],
            "label": row["date"][:7],
            "month": int(row["month"]),
            "oni_anomaly_c": round(float(row["oni_anomaly_c"]), 2),
            "roni_anomaly_c": round(float(row["roni_anomaly_c"]), 2),
            "soi_3month": round(float(row["soi_3month"]), 1),
            "intensity": round(min(1.0, abs(float(row["oni_anomaly_c"])) / 2.5), 3),
        }
        for i, (_, row) in enumerate(tail35.iterrows())
    ]
