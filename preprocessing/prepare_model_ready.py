"""
================================================================================
FINAL YEAR PROJECT — ENSO PREPROCESSING & MODEL-READY PIPELINE
================================================================================
Location: ENSO_Preprocessing/preprocessing/prepare_model_ready.py
Inputs  : data/enso_cleaned.csv  (fallback: enso_monthly_merged_full_season_names.csv)
Outputs : data/enso_model_ready_v2_1m.csv
          data/enso_model_ready_v2_3m.csv
          reports/preprocessing_pipeline_log.txt
          reports/missing_values_summary_v2.csv
          reports/split_summary_v2.csv
================================================================================
"""

from pathlib import Path
import pandas as pd
import numpy as np

# =============================================================================
# SECTION 1 — PATHS AND CONFIGURATION (ADAPTED TO YOUR PROJECT TREE)
# =============================================================================
# __file__ is ENSO_Preprocessing/preprocessing/prepare_model_ready.py
# .parent        -> preprocessing/
# .parent.parent -> ENSO_Preprocessing/
PROJECT_ROOT = Path(__file__).resolve().parent.parent

DATA_DIR    = PROJECT_ROOT / "data"
REPORTS_DIR = PROJECT_ROOT / "reports"
REPORTS_DIR.mkdir(parents=True, exist_ok=True)

CLEANED_FILE = DATA_DIR / "enso_cleaned.csv"
RAW_FILE     = DATA_DIR / "enso_monthly_merged_full_season_names.csv"

OUTPUT_1M     = DATA_DIR / "enso_model_ready_v2_1m.csv"
OUTPUT_3M     = DATA_DIR / "enso_model_ready_v2_3m.csv"
LOG_FILE      = REPORTS_DIR / "preprocessing_pipeline_log.txt"
MISSING_CSV   = REPORTS_DIR / "missing_values_summary_v2.csv"
SPLIT_CSV     = REPORTS_DIR / "split_summary_v2.csv"

# ONI classification threshold (°C): >= +0.5 El Niño, <= -0.5 La Niña
ONI_THRESHOLD = 0.5

# Backward-looking lag lengths (months)
LAGS = [1, 2, 3, 6, 12]

# Rolling windows for ONI mean and std (months)
ROLL_WINDOWS = [3, 6]

# Start date ensuring SOI is populated (first non-null SOI is 1951-02)
MIN_START_DATE = pd.Timestamp("1951-02-01")

# Chronological split proportions: Train / Validation / Test
SPLIT_PROPORTIONS = (0.70, 0.15, 0.15)

# Columns intentionally excluded due to high missingness (>35%)
SPARSE_COLUMNS = {
    "nino34_weekly_mean_c": (
        "~41% missing (starts 1981-09); redundant with monthly ONI"
    ),
    "nino34_weekly_weeks_in_mean": (
        "~41% missing (starts 1981-09); metadata for weekly mean only"
    ),
    "heat_content_180w_100w_anomaly_c": (
        "~38% missing (starts 1979-01); too sparse for safe imputation"
    ),
}

# =============================================================================
# LOGGING HELPER
# =============================================================================
LOG_LINES = []

def log(msg: str) -> None:
    print(msg)
    LOG_LINES.append(str(msg))

# =============================================================================
# SECTION 2 — LOAD INPUT DATASET (WITH FALLBACK & COLUMN CHECK)
# =============================================================================
log("=" * 72)
log("SECTION 2 — LOAD INPUT DATASET")
log("=" * 72)

REQUIRED_BASE_COLS = [
    "year", "month", "oni_anomaly_c", "roni_anomaly_c", "soi_3month"
]

def load_valid_csv() -> tuple[pd.DataFrame, Path]:
    """Prefer enso_cleaned.csv; fall back to raw merged CSV if missing/invalid."""
    for candidate in [CLEANED_FILE, RAW_FILE]:
        if candidate.exists():
            tmp = pd.read_csv(candidate)
            missing = [c for c in REQUIRED_BASE_COLS if c not in tmp.columns]
            if not missing:
                return tmp, candidate
            log(f"⚠ {candidate.name} missing required columns {missing}; trying next.")
    raise FileNotFoundError(
        f"Neither {CLEANED_FILE.name} nor {RAW_FILE.name} has required columns."
    )

df_raw, input_path = load_valid_csv()
log(f"Loaded input : {input_path.relative_to(PROJECT_ROOT)}")
log(f"Shape        : {df_raw.shape[0]} rows × {df_raw.shape[1]} columns")
log(f"Columns      : {list(df_raw.columns)}")

# =============================================================================
# SECTION 3 — DATE CONSTRUCTION AND CHRONOLOGICAL SORTING
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 3 — DATE CONSTRUCTION & SORTING")
log("=" * 72)

df = df_raw.copy()

# Always rebuild 'date' from year/month to guarantee consistent month-start format
df["date"] = pd.to_datetime(
    dict(year=df["year"], month=df["month"], day=1),
    errors="coerce"
)

bad_dates = int(df["date"].isna().sum())
if bad_dates > 0:
    log(f"⚠ Dropping {bad_dates} rows with invalid year/month dates.")
    df = df[df["date"].notna()].copy()
else:
    log("✓ All year/month combinations produced valid dates.")

df = df.sort_values("date").reset_index(drop=True)

# Remove duplicate dates (keep first occurrence)
dups = int(df["date"].duplicated().sum())
if dups > 0:
    log(f"⚠ Removing {dups} duplicate date rows (keeping first).")
    df = df.drop_duplicates(subset=["date"], keep="first").reset_index(drop=True)
else:
    log("✓ No duplicate dates found.")

log(f"Date range   : {df['date'].min().date()} → {df['date'].max().date()}")
log(f"Total rows   : {len(df)}")

# =============================================================================
# SECTION 4 — NUMERIC TYPE CONVERSION & MISSINGNESS AUDIT
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 4 — TYPE CONVERSION & MISSINGNESS AUDIT")
log("=" * 72)

NUMERIC_COLS = [
    "oni_anomaly_c",
    "roni_anomaly_c",
    "soi_3month",
    "heat_content_180w_100w_anomaly_c",
    "nino34_weekly_mean_c",
    "nino34_weekly_weeks_in_mean",
]
for col in NUMERIC_COLS:
    if col in df.columns:
        # Blank strings / spaces become NaN; do NOT fill here
        df[col] = pd.to_numeric(df[col], errors="coerce")

# Record missingness before dropping sparse columns
audit_rows = []
for col in df.columns:
    miss_cnt = int(df[col].isna().sum())
    miss_pct = round(float(df[col].isna().mean() * 100), 2)
    first_valid = (
        df.loc[df[col].notna(), "date"].min().date().isoformat()
        if df[col].notna().any() else None
    )
    audit_rows.append({
        "column": col,
        "missing_count": miss_cnt,
        "missing_pct": miss_pct,
        "first_valid_date": first_valid
    })

audit_df = pd.DataFrame(audit_rows)
audit_df.to_csv(MISSING_CSV, index=False)
log(f"Saved missingness audit: {MISSING_CSV.relative_to(PROJECT_ROOT)}")

# =============================================================================
# SECTION 5 — REMOVE SPARSE COLUMNS & FILTER FULL-COVERAGE PERIOD
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 5 — SPARSE COLUMN REMOVAL & PERIOD FILTER")
log("=" * 72)

for col, reason in SPARSE_COLUMNS.items():
    if col in df.columns:
        log(f"Dropping '{col}': {reason}")
        df = df.drop(columns=[col])

# Filter to period where SOI is available
before_filter = len(df)
df = df[df["date"] >= MIN_START_DATE].reset_index(drop=True)
log(f"Filtered >= {MIN_START_DATE.date()}: removed {before_filter - len(df)} rows, "
    f"{len(df)} remain.")

# Drop any remaining rows missing essential predictors (usually boundary rows)
ESSENTIAL_COLS = ["oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
before_dropna = len(df)
df = df.dropna(subset=ESSENTIAL_COLS).reset_index(drop=True)
log(f"Dropped {before_dropna - len(df)} rows with missing essential predictors.")

# =============================================================================
# SECTION 6 — LEAKAGE-SAFE FEATURE ENGINEERING
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 6 — FEATURE ENGINEERING (STRICTLY PAST-ONLY)")
log("=" * 72)

# 6a. Lag features: shift(+k) pulls past observations into current row
LAG_SPEC = {
    "oni_anomaly_c": "oni",
    "roni_anomaly_c": "roni",
    "soi_3month": "soi",
}
for col, short in LAG_SPEC.items():
    for k in LAGS:
        df[f"{short}_lag_{k}"] = df[col].shift(k)

log(f"✓ Created lag features for lags {LAGS}")

# 6b. Rolling mean & std (min_periods=w prevents partial-window bias)
for w in ROLL_WINDOWS:
    df[f"oni_rolling_mean_{w}"] = (
        df["oni_anomaly_c"].rolling(window=w, min_periods=w).mean()
    )
    df[f"oni_rolling_std_{w}"] = (
        df["oni_anomaly_c"].rolling(window=w, min_periods=w).std()
    )

log(f"✓ Created rolling mean/std features for windows {ROLL_WINDOWS}")

# 6c. Cyclical seasonal encoding (month)
df["month_sin"] = np.sin(2 * np.pi * df["month"] / 12.0)
df["month_cos"] = np.cos(2 * np.pi * df["month"] / 12.0)
log("✓ Created month_sin and month_cos")

# =============================================================================
# SECTION 7 — TARGET CONSTRUCTION (FUTURE ONI + DERIVED PHASE)
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 7 — TARGET CONSTRUCTION")
log("=" * 72)

# shift(-h) aligns the future ONI value at t+h with prediction time t
df["target_oni_1m"] = df["oni_anomaly_c"].shift(-1)
df["target_oni_3m"] = df["oni_anomaly_c"].shift(-3)

def classify_oni(value: float) -> object:
    """Apply NOAA ONI 0.5°C threshold rule to a continuous anomaly."""
    if pd.isna(value):
        return np.nan
    if value >= ONI_THRESHOLD:
        return "El Nino"
    if value <= -ONI_THRESHOLD:
        return "La Nina"
    return "Neutral"

df["target_phase_1m"] = df["target_oni_1m"].apply(classify_oni)
df["target_phase_3m"] = df["target_oni_3m"].apply(classify_oni)

log("✓ Created target_oni_1m, target_oni_3m, target_phase_1m, target_phase_3m")

# =============================================================================
# SECTION 8 — DEFINE FEATURE SET & BUILD MODEL-READY DATAFRAMES
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 8 — MODEL-READY DATASET CONSTRUCTION")
log("=" * 72)

FEATURE_COLS = (
    ["oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    + [f"oni_lag_{k}"  for k in LAGS]
    + [f"roni_lag_{k}" for k in LAGS]
    + [f"soi_lag_{k}"  for k in LAGS]
    + [f"oni_rolling_mean_{w}" for w in ROLL_WINDOWS]
    + [f"oni_rolling_std_{w}"  for w in ROLL_WINDOWS]
    + ["month_sin", "month_cos"]
)

log(f"Total model features: {len(FEATURE_COLS)}")

# Drop rows where any engineered feature or the target is NaN
df_1m = df.dropna(subset=FEATURE_COLS + ["target_oni_1m"]).reset_index(drop=True)
df_3m = df.dropna(subset=FEATURE_COLS + ["target_oni_3m"]).reset_index(drop=True)

log(f"1-month dataset shape: {df_1m.shape[0]} rows "
    f"({df_1m['date'].min().date()} → {df_1m['date'].max().date()})")
log(f"3-month dataset shape: {df_3m.shape[0]} rows "
    f"({df_3m['date'].min().date()} → {df_3m['date'].max().date()})")

# =============================================================================
# SECTION 9 — CHRONOLOGICAL TRAIN / VALIDATION / TEST SPLIT
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 9 — CHRONOLOGICAL SPLIT")
log("=" * 72)

def assign_chronological_split(data: pd.DataFrame) -> pd.DataFrame:
    """Assign train/validation/test strictly by time order (no shuffling)."""
    n = len(data)
    n_train = int(n * SPLIT_PROPORTIONS[0])
    n_val   = int(n * SPLIT_PROPORTIONS[1])
    n_test  = n - n_train - n_val
    labels = (
        ["train"] * n_train
        + ["validation"] * n_val
        + ["test"] * n_test
    )
    out = data.copy()
    out["split"] = labels
    return out

df_1m = assign_chronological_split(df_1m)
df_3m = assign_chronological_split(df_3m)

# Build a summary table of split boundaries for both horizons
summary_rows = []
for horizon_name, frame, target in [
    ("1m", df_1m, "target_oni_1m"),
    ("3m", df_3m, "target_oni_3m"),
]:
    for sp in ["train", "validation", "test"]:
        sub = frame[frame["split"] == sp]
        summary_rows.append({
            "horizon": horizon_name,
            "split": sp,
            "rows": len(sub),
            "start_date": sub["date"].min().date(),
            "end_date": sub["date"].max().date(),
            "target_mean": round(float(sub[target].mean()), 4),
            "target_std": round(float(sub[target].std()), 4),
        })

split_summary = pd.DataFrame(summary_rows)
split_summary.to_csv(SPLIT_CSV, index=False)
log(f"Split summary saved to: {SPLIT_CSV.relative_to(PROJECT_ROOT)}")
print(split_summary.to_string(index=False))

# Phase distribution tables for scientific review
log("\n1-month target phase distribution by split:")
print(pd.crosstab(df_1m["split"], df_1m["target_phase_1m"]))
log("\n3-month target phase distribution by split:")
print(pd.crosstab(df_3m["split"], df_3m["target_phase_3m"]))

# =============================================================================
# SECTION 10 — INTEGRITY & LEAKAGE VALIDATION CHECKS
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 10 — VALIDATION CHECKS")
log("=" * 72)

def validate_output(frame: pd.DataFrame, target_col: str, label: str) -> None:
    # 1. No NaN in features or target
    assert int(frame[FEATURE_COLS].isna().sum().sum()) == 0, f"{label}: NaN in features"
    assert int(frame[target_col].isna().sum()) == 0, f"{label}: NaN in target"

    # 2. Strict chronological ordering
    assert frame["date"].is_monotonic_increasing, f"{label}: dates not sorted"
    assert int(frame["date"].duplicated().sum()) == 0, f"{label}: duplicate dates"

    # 3. Split order and no boundary overlap
    order_map = {"train": 0, "validation": 1, "test": 2}
    assert frame["split"].map(order_map).is_monotonic_increasing, f"{label}: split order broken"

    train_end = frame.loc[frame["split"] == "train", "date"].max()
    val_start = frame.loc[frame["split"] == "validation", "date"].min()
    val_end   = frame.loc[frame["split"] == "validation", "date"].max()
    test_start = frame.loc[frame["split"] == "test", "date"].min()

    assert train_end < val_start, f"{label}: train/val overlap"
    assert val_end < test_start, f"{label}: val/test overlap"

    # 4. Target alignment check: target at row i must equal ONI at i+h
    horizon = 1 if target_col.endswith("1m") else 3
    expected_future_oni = frame["oni_anomaly_c"].shift(-horizon)
    # Only compare within continuous date blocks (all rows here are monthly contiguous)
    aligned = frame[target_col].iloc[:-horizon].reset_index(drop=True)
    future  = expected_future_oni.iloc[:-horizon].reset_index(drop=True)
    # Skip if the last rows of horizon were dropped at file end; compare overlapping non-null
    mask = future.notna()
    if mask.any():
        diff = (aligned[mask] - future[mask]).abs().max()
        assert diff < 1e-9, f"{label}: target alignment mismatch (diff={diff})"

    log(f"✓ {label}: all integrity & alignment checks passed")

validate_output(df_1m, "target_oni_1m", "1-month dataset")
validate_output(df_3m, "target_oni_3m", "3-month dataset")

# =============================================================================
# SECTION 11 — SAVE MODEL-READY CSVs (NON-DESTRUCTIVE)
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 11 — SAVE OUTPUT DATASETS")
log("=" * 72)

ID_COLS = ["date", "year", "month", "split"]
REF_COLS = ["oni_event_classification", "roni_event_classification"]
# Keep only reference columns that actually exist in input
REF_COLS = [c for c in REF_COLS if c in df.columns]

out_1m_cols = ID_COLS + FEATURE_COLS + ["target_oni_1m", "target_phase_1m"] + REF_COLS
out_3m_cols = ID_COLS + FEATURE_COLS + ["target_oni_3m", "target_phase_3m"] + REF_COLS

df_1m[out_1m_cols].to_csv(OUTPUT_1M, index=False)
df_3m[out_3m_cols].to_csv(OUTPUT_3M, index=False)

log(f"✓ Saved 1-month dataset: {OUTPUT_1M.relative_to(PROJECT_ROOT)}")
log(f"✓ Saved 3-month dataset: {OUTPUT_3M.relative_to(PROJECT_ROOT)}")

# Write audit log file
LOG_FILE.write_text("\n".join(LOG_LINES), encoding="utf-8")
print(f"\n✓ Log saved: {LOG_FILE.relative_to(PROJECT_ROOT)}")
print("\nPREPROCESSING PIPELINE COMPLETE.")