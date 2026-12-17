"""
Finalize the winning model (Ridge), add pred_final, run test evaluation ONCE,
and save the trained model artifact for app/GenAI use.

Writes to NEW files to avoid file-lock issues on Windows.
"""
from pathlib import Path
import joblib
import pandas as pd
import numpy as np
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_DIR     = PROJECT_ROOT / "data"
REPORTS_DIR  = PROJECT_ROOT / "reports"

INPUT_FILE   = DATA_DIR / "enso_model_ready_v2_1m.csv"
VAL_PRED_IN  = REPORTS_DIR / "val_predictions_v1.csv"
VAL_PRED_OUT = REPORTS_DIR / "val_predictions_final_v1.csv"    # NEW FILE
TEST_PRED_OUT = REPORTS_DIR / "test_predictions_v1.csv"
TEST_METRIC_OUT = REPORTS_DIR / "model_comparison_test_v1.csv"

ARTIFACT_DIR = REPORTS_DIR / "artifacts"
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)

LAGS = [1, 2, 3, 6, 12]
ROLL_WINDOWS = [3, 6]
FEATURE_COLS = (
    ["oni_anomaly_c", "roni_anomaly_c", "soi_3month"]
    + [f"oni_lag_{k}" for k in LAGS]
    + [f"roni_lag_{k}" for k in LAGS]
    + [f"soi_lag_{k}" for k in LAGS]
    + [f"oni_rolling_mean_{w}" for w in ROLL_WINDOWS]
    + [f"oni_rolling_std_{w}" for w in ROLL_WINDOWS]
    + ["month_sin", "month_cos"]
)
TARGET_COL = "target_oni_1m"
PHASE_COL  = "target_phase_1m"


def safe_write(df: pd.DataFrame, path: Path, label: str) -> Path:
    """Write CSV, falling back to a timestamped filename if locked."""
    try:
        df.to_csv(path, index=False)
        print(f"✓ {label} → {path.name}")
        return path
    except PermissionError:
        alt = path.with_name(f"{path.stem}_alt{path.suffix}")
        df.to_csv(alt, index=False)
        print(f"⚠ {label}: '{path.name}' locked, wrote to '{alt.name}' instead")
        return alt


# --- 1. Load val predictions and add pred_final ---------------------------
val = pd.read_csv(VAL_PRED_IN, parse_dates=["date"])
if "pred_ridge" not in val.columns:
    raise ValueError(f"'pred_ridge' not found in {VAL_PRED_IN}")
val["pred_final"] = val["pred_ridge"]
safe_write(val, VAL_PRED_OUT, "Val predictions with pred_final")

# --- 2. Train Ridge on training split, evaluate ONCE on test --------------
df = pd.read_csv(INPUT_FILE, parse_dates=["date"])
train = df[df["split"] == "train"].reset_index(drop=True)
test  = df[df["split"] == "test"].reset_index(drop=True)

X_train, y_train = train[FEATURE_COLS].values, train[TARGET_COL].values
X_test,  y_test  = test[FEATURE_COLS].values,  test[TARGET_COL].values

model = Ridge(alpha=1.0, random_state=42)
model.fit(X_train, y_train)

y_pred_test = model.predict(X_test)

mae  = mean_absolute_error(y_test, y_pred_test)
rmse = np.sqrt(mean_squared_error(y_test, y_pred_test))
r2   = r2_score(y_test, y_pred_test)

print("\n=== FINAL TEST EVALUATION (Ridge) ===")
print(f"MAE  : {mae:.4f}")
print(f"RMSE : {rmse:.4f}")
print(f"R2   : {r2:.4f}")
print(f"n    : {len(y_test)}")

metrics_df = pd.DataFrame([{
    "model": "Ridge", "split": "test",
    "MAE": mae, "RMSE": rmse, "R2": r2, "n": len(y_test)
}])
safe_write(metrics_df, TEST_METRIC_OUT, "Test metrics")

# Per-row test predictions
test_out = test[["date", "month", TARGET_COL, PHASE_COL]].copy()
test_out["pred_final"] = y_pred_test
safe_write(test_out, TEST_PRED_OUT, "Test predictions")

# --- 3. Save the model artifact -------------------------------------------
joblib.dump(model, ARTIFACT_DIR / "ridge_1m.joblib")
(ARTIFACT_DIR / "feature_columns.txt").write_text("\n".join(FEATURE_COLS))
(ARTIFACT_DIR / "chosen_model.txt").write_text("Ridge")
print(f"✓ Saved model artifact: {ARTIFACT_DIR / 'ridge_1m.joblib'}")
print(f"✓ Saved feature column order: {ARTIFACT_DIR / 'feature_columns.txt'}")
print(f"✓ Saved chosen model marker: {ARTIFACT_DIR / 'chosen_model.txt'}")