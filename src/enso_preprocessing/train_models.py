"""
================================================================================
FINAL YEAR PROJECT — ENSO MODEL TRAINING & EVALUATION
================================================================================
Location: src/enso_preprocessing/train_models.py
Inputs  : data/enso_model_ready_v2_1m.csv  (1-month horizon)
Outputs : reports/model_comparison_v1.csv
          reports/eval_by_phase_v1.csv
          reports/eval_by_month_v1.csv
          reports/eval_by_strength_v1.csv
          reports/val_predictions_v1.csv
          reports/model_comparison_v1.png
================================================================================
"""

from pathlib import Path
import warnings
warnings.filterwarnings("ignore")

import numpy as np
import pandas as pd
import joblib
import matplotlib
matplotlib.use("Agg")   # non-interactive backend (safe in VS Code terminals)
import matplotlib.pyplot as plt

from sklearn.linear_model import Ridge
from sklearn.ensemble import RandomForestRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

# XGBoost is optional — if it is not installed, we skip it cleanly
try:
    from xgboost import XGBRegressor
    HAS_XGB = True
except ImportError:
    HAS_XGB = False


# =============================================================================
# SECTION 1 — PATHS AND CONFIGURATION
# =============================================================================
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent   # src/enso_preprocessing/train_models.py -> ENSO_Preprocessing/
DATA_DIR     = PROJECT_ROOT / "data"
REPORTS_DIR  = PROJECT_ROOT / "reports"
REPORTS_DIR.mkdir(parents=True, exist_ok=True)

INPUT_FILE = DATA_DIR / "enso_model_ready_v2_1m.csv"

# ---- Decision flags ---------------------------------------------------------
# Per your earlier decision: scaling off by default.
# Ridge gets scaling only if you flip this to True.
USE_SCALER_FOR_RIDGE = False

# Per project methodology: test set is used ONCE, at the very end.
# Leave this False while you are comparing models on validation.
RUN_TEST_EVAL = False

RANDOM_STATE = 42   # reproducibility

# ---- Feature list (must match FEATURE_COLS in preprocessing exactly) --------
LAGS = [1, 2, 3, 6, 12]
ROLL_WINDOWS = [3, 6]

FEATURE_COLS = (
    ["oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    + [f"oni_lag_{k}"  for k in LAGS]
    + [f"roni_lag_{k}" for k in LAGS]
    + [f"soi_lag_{k}"  for k in LAGS]
    + [f"oni_rolling_mean_{w}" for w in ROLL_WINDOWS]
    + [f"oni_rolling_std_{w}"  for w in ROLL_WINDOWS]
    + ["month_sin", "month_cos"]
)

TARGET_COL      = "target_oni_1m"
TARGET_PHASE    = "target_phase_1m"
PERSIST_SOURCE  = "oni_anomaly_c"


# =============================================================================
# LOGGING HELPER
# =============================================================================
LOG_LINES = []
def log(msg: str) -> None:
    print(msg)
    LOG_LINES.append(str(msg))


# =============================================================================
# SECTION 2 — LOAD DATASET & VERIFY SCHEMA
# =============================================================================
log("=" * 72)
log("SECTION 2 — LOAD MODEL-READY DATASET")
log("=" * 72)

if not INPUT_FILE.exists():
    raise FileNotFoundError(
        f"Missing {INPUT_FILE}. Run preprocessing/prepare_model_ready.py first."
    )

df = pd.read_csv(INPUT_FILE, parse_dates=["date"])
log(f"Loaded : {INPUT_FILE.relative_to(PROJECT_ROOT)}")
log(f"Shape  : {df.shape[0]} rows × {df.shape[1]} columns")

# Schema checks — fail loudly if any expected column is absent
required = FEATURE_COLS + [TARGET_COL, TARGET_PHASE, PERSIST_SOURCE, "split", "date", "month"]
missing_cols = [c for c in required if c not in df.columns]
if missing_cols:
    raise ValueError(f"Dataset missing required columns: {missing_cols}")
log("✓ Schema check passed")

# Split presence
unique_splits = set(df["split"].unique())
log(f"Splits present: {unique_splits}")
for sp in ["train", "validation", "test"]:
    if sp not in unique_splits:
        raise ValueError(f"Split '{sp}' missing from dataset")


# =============================================================================
# SECTION 3 — SPLIT INTO TRAIN / VALIDATION / TEST
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 3 — SPLIT")
log("=" * 72)

train = df[df["split"] == "train"].reset_index(drop=True)
val   = df[df["split"] == "validation"].reset_index(drop=True)
test  = df[df["split"] == "test"].reset_index(drop=True)

log(f"train      : {len(train):>4} rows  "
    f"({train['date'].min().date()} → {train['date'].max().date()})")
log(f"validation : {len(val):>4} rows  "
    f"({val['date'].min().date()} → {val['date'].max().date()})")
log(f"test       : {len(test):>4} rows  "
    f"({test['date'].min().date()} → {test['date'].max().date()})")

X_train = train[FEATURE_COLS].values
y_train = train[TARGET_COL].values

X_val = val[FEATURE_COLS].values
y_val = val[TARGET_COL].values


# =============================================================================
# SECTION 4 — METRIC & BREAKDOWN HELPERS
# =============================================================================
def regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    """Compute MAE, RMSE, R² in one call."""
    return {
        "MAE":  float(mean_absolute_error(y_true, y_pred)),
        "RMSE": float(np.sqrt(mean_squared_error(y_true, y_pred))),
        "R2":   float(r2_score(y_true, y_pred)),
        "n":    int(len(y_true)),
    }


def evaluate_by_group(val_df: pd.DataFrame,
                      y_pred: np.ndarray,
                      group_col: str,
                      group_fn=None) -> pd.DataFrame:
    """
    Group validation rows by a column (or by a function of the row)
    and report MAE / RMSE / n per group.
    """
    tmp = val_df.copy()
    tmp["pred"] = y_pred
    tmp["true"] = val_df[TARGET_COL].values

    if group_fn is not None:
        tmp["_group"] = tmp.apply(group_fn, axis=1)
        key = "_group"
    else:
        key = group_col

    rows = []
    for g, sub in tmp.groupby(key, dropna=False):
        if len(sub) < 3:   # skip ultra-small groups (noise)
            continue
        rows.append({
            "group":       g,
            "MAE":         float(mean_absolute_error(sub["true"], sub["pred"])),
            "RMSE":        float(np.sqrt(mean_squared_error(sub["true"], sub["pred"]))),
            "n":           int(len(sub)),
        })
    return pd.DataFrame(rows)


def strength_bin(onit: float) -> str:
    """Bin the target ONI value into 'weak' / 'moderate' / 'strong'."""
    a = abs(onit)
    if a >= 1.0:
        return "strong (|ONI|>=1.0)"
    if a >= 0.5:
        return "moderate (0.5-1.0)"
    return "weak (<0.5)"


# =============================================================================
# SECTION 5 — MODEL DEFINITIONS & TRAINING
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 5 — TRAIN MODELS ON TRAINING SPLIT")
log("=" * 72)

# Dict: model_name -> (fitted_predictor_callable, metadata)
trained_models = {}
scaler_ridge = None   # only populated if USE_SCALER_FOR_RIDGE = True

# ---- 5a. Persistence baseline ---------------------------------------------
# "The future ONI equals the current ONI." No learning, no parameters.
# This is the bar every other model must beat.
log("\n[1/4] Persistence baseline (predict target = current ONI)")
def predict_persistence(val_df: pd.DataFrame) -> np.ndarray:
    return val_df[PERSIST_SOURCE].values

trained_models["Persistence"] = {
    "predict_fn": predict_persistence,
    "takes_df":   True,
    "note":       "no training"
}
log("     ✓ ready")


# ---- 5b. Ridge regression -------------------------------------------------
log("\n[2/4] Ridge regression (alpha=1.0)")
if USE_SCALER_FOR_RIDGE:
    scaler_ridge = StandardScaler()
    X_train_ridge = scaler_ridge.fit_transform(X_train)
    log("     scaler fit on TRAIN ONLY (StandardScaler)")
else:
    X_train_ridge = X_train
    log("     USE_SCALER_FOR_RIDGE = False → training on raw features")

ridge_model = Ridge(alpha=1.0, random_state=RANDOM_STATE)
ridge_model.fit(X_train_ridge, y_train)

def predict_ridge(val_df: pd.DataFrame) -> np.ndarray:
    Xv = val_df[FEATURE_COLS].values
    if scaler_ridge is not None:
        Xv = scaler_ridge.transform(Xv)
    return ridge_model.predict(Xv)

trained_models["Ridge"] = {"predict_fn": predict_ridge, "takes_df": True}
log("     ✓ trained")


# ---- 5c. Random Forest ----------------------------------------------------
log("\n[3/4] Random Forest Regressor (n_estimators=500, max_depth=None)")
rf_model = RandomForestRegressor(
    n_estimators=500,
    max_depth=None,
    min_samples_leaf=2,
    random_state=RANDOM_STATE,
    n_jobs=-1,
)
rf_model.fit(X_train, y_train)

def predict_rf(val_df: pd.DataFrame) -> np.ndarray:
    return rf_model.predict(val_df[FEATURE_COLS].values)

trained_models["Random Forest"] = {"predict_fn": predict_rf, "takes_df": True}
log("     ✓ trained")


# ---- 5d. XGBoost ----------------------------------------------------------
if HAS_XGB:
    log("\n[4/4] XGBoost Regressor (n_estimators=500, learning_rate=0.05)")
    xgb_model = XGBRegressor(
        n_estimators=500,
        learning_rate=0.05,
        max_depth=4,
        subsample=0.9,
        colsample_bytree=0.9,
        random_state=RANDOM_STATE,
        n_jobs=-1,
        verbosity=0,
    )
    xgb_model.fit(X_train, y_train)

    def predict_xgb(val_df: pd.DataFrame) -> np.ndarray:
        return xgb_model.predict(val_df[FEATURE_COLS].values)

    trained_models["XGBoost"] = {"predict_fn": predict_xgb, "takes_df": True}
    log("     ✓ trained")
else:
    log("\n[4/4] XGBoost not installed — skipping. Install with:  uv add xgboost")


# =============================================================================
# SECTION 6 — VALIDATION EVALUATION (ALL MODELS)
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 6 — VALIDATION EVALUATION")
log("=" * 72)

comparison_rows   = []
val_predictions   = val[["date", "month", TARGET_COL, TARGET_PHASE]].copy()
phase_breakdowns  = []
month_breakdowns  = []
strength_breakdowns = []

for name, spec in trained_models.items():
    preds = spec["predict_fn"](val)
    val_predictions[f"pred_{name.replace(' ', '_').lower()}"] = preds

    m = regression_metrics(y_val, preds)
    comparison_rows.append({
        "model":  name,
        "split":  "validation",
        **m,
    })
    log(f"  {name:<15}  MAE={m['MAE']:.4f}  RMSE={m['RMSE']:.4f}  "
        f"R²={m['R2']:.4f}  (n={m['n']})")

    # Per-phase breakdown
    pb = evaluate_by_group(val, preds, group_col=TARGET_PHASE)
    pb["model"] = name
    phase_breakdowns.append(pb)

    # Per-calendar-month breakdown
    mb = evaluate_by_group(val, preds, group_col="month")
    mb["model"] = name
    month_breakdowns.append(mb)

    # Per-strength breakdown
    sb = evaluate_by_group(
        val, preds,
        group_col=None,
        group_fn=lambda row: strength_bin(row[TARGET_COL]),
    )
    sb["model"] = name
    strength_breakdowns.append(sb)


# =============================================================================
# SECTION 7 — SAVE VALIDATION RESULTS
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 7 — SAVE RESULTS")
log("=" * 72)

comparison_df = pd.DataFrame(comparison_rows).sort_values("MAE").reset_index(drop=True)
comparison_df.to_csv(REPORTS_DIR / "model_comparison_v1.csv", index=False)
log(f"✓ {REPORTS_DIR / 'model_comparison_v1.csv'}")

pd.concat(phase_breakdowns, ignore_index=True).to_csv(
    REPORTS_DIR / "eval_by_phase_v1.csv", index=False
)
log(f"✓ {REPORTS_DIR / 'eval_by_phase_v1.csv'}")

pd.concat(month_breakdowns, ignore_index=True).to_csv(
    REPORTS_DIR / "eval_by_month_v1.csv", index=False
)
log(f"✓ {REPORTS_DIR / 'eval_by_month_v1.csv'}")

pd.concat(strength_breakdowns, ignore_index=True).to_csv(
    REPORTS_DIR / "eval_by_strength_v1.csv", index=False
)
log(f"✓ {REPORTS_DIR / 'eval_by_strength_v1.csv'}")

val_predictions.to_csv(REPORTS_DIR / "val_predictions_v1.csv", index=False)
log(f"✓ {REPORTS_DIR / 'val_predictions_v1.csv'}")


# =============================================================================
# SECTION 8 — MODEL COMPARISON PLOT
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 8 — MODEL COMPARISON PLOT")
log("=" * 72)

fig, ax = plt.subplots(figsize=(8, 4.5))
bars = ax.bar(comparison_df["model"], comparison_df["MAE"],
              color=["#888" if m == "Persistence" else "#3366cc"
                     for m in comparison_df["model"]])
ax.set_ylabel("MAE (°C)")
ax.set_title("Validation MAE by model — lower is better")
ax.axhline(comparison_df.loc[comparison_df["model"] == "Persistence", "MAE"].values[0],
           color="red", linestyle="--", linewidth=1, label="Persistence baseline")
ax.legend()
for b, v in zip(bars, comparison_df["MAE"]):
    ax.text(b.get_x() + b.get_width()/2, v, f"{v:.3f}",
            ha="center", va="bottom", fontsize=9)
plt.tight_layout()
plt.savefig(REPORTS_DIR / "model_comparison_v1.png", dpi=150)
plt.close()
log(f"✓ {REPORTS_DIR / 'model_comparison_v1.png'}")


# =============================================================================
# SECTION 9 — OPTIONAL: TEST SET EVALUATION (GATED)
# =============================================================================
log("\n" + "=" * 72)
log("SECTION 9 — TEST SET EVALUATION")
log("=" * 72)

if not RUN_TEST_EVAL:
    log("⏸  RUN_TEST_EVAL = False — test set left untouched.")
    log("   When you have selected a model (or models) from the validation")
    log("   results, flip RUN_TEST_EVAL = True and re-run.")
else:
    log("⚠  RUN_TEST_EVAL = True — evaluating on test set ONCE.")
    X_test = test[FEATURE_COLS].values
    y_test = test[TARGET_COL].values

    test_rows = []
    for name, spec in trained_models.items():
        preds = spec["predict_fn"](test)
        m = regression_metrics(y_test, preds)
        test_rows.append({"model": name, "split": "test", **m})
        log(f"  {name:<15}  MAE={m['MAE']:.4f}  RMSE={m['RMSE']:.4f}  "
            f"R²={m['R2']:.4f}  (n={m['n']})")

    pd.DataFrame(test_rows).sort_values("MAE").to_csv(
        REPORTS_DIR / "model_comparison_test_v1.csv", index=False
    )
    log(f"✓ {REPORTS_DIR / 'model_comparison_test_v1.csv'}")


# =============================================================================
# SECTION 10 — SUMMARY
# =============================================================================
log("\n" + "=" * 72)
log("TRAINING & EVALUATION COMPLETE")
log("=" * 72)

log("\nValidation leaderboard (sorted by MAE):")
log(comparison_df.to_string(index=False))

log("\nReminder: do NOT claim the model is accurate based on validation alone.")
log("         The test set evaluation is the final, honest check.")