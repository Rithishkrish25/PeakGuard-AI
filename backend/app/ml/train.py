"""Train PeakGuard models. Time-based split only (70/15/15 chronological).

Run from backend/:  python -m app.ml.train
Artifacts: models/model.pkl, models/metrics.json, models/features.json,
data/peakguard.duckdb (dataset + feature table).
"""
from __future__ import annotations

import json
import os
import pickle
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
os.environ.setdefault("MKL_NUM_THREADS", "2")

import numpy as np
import pandas as pd
from sklearn.ensemble import ExtraTreesRegressor, IsolationForest
from sklearn.inspection import permutation_importance

from app.ml.features import FEATURES, TARGET, build_features, clean

BACKEND = Path(__file__).resolve().parents[2]
PEAK_THRESHOLD_KVA = 900.0  # 90% of 1000 kVA contract demand
MODEL_VERSION = "peakguard-lgbm-v1.0.0"
SEED = 42


def metrics(actual: np.ndarray, pred: np.ndarray) -> dict:
    err = pred - actual
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    smape = float(np.mean(2 * np.abs(err) /
                          (np.abs(actual) + np.abs(pred) + 1e-9)) * 100)
    peak = actual > PEAK_THRESHOLD_KVA
    pred_peak = pred > PEAK_THRESHOLD_KVA
    tp = int((peak & pred_peak).sum())
    fp = int((~peak & pred_peak).sum())
    fn = int((peak & ~pred_peak).sum())
    tn = int((~peak & ~pred_peak).sum())
    return {
        "mae": round(mae, 2), "rmse": round(rmse, 2), "smape": round(smape, 2),
        "peak_recall": round(tp / (tp + fn), 4) if tp + fn else 0.0,
        "false_alarm_rate": round(fp / (fp + tn), 4) if fp + tn else 0.0,
        "peak_magnitude_error_kva": round(
            float(np.mean(np.abs(err[peak]))) if peak.any() else 0.0, 2),
        "peak_events": int(peak.sum()),
    }


def load_dataset() -> pd.DataFrame:
    path = BACKEND / "data" / "synthetic_factory_load.csv"
    if not path.exists():
        from app.data_gen import generate
        df = generate()
        path.parent.mkdir(parents=True, exist_ok=True)
        out = df.copy()
        out["timestamp"] = out["timestamp"].dt.strftime("%Y-%m-%dT%H:%M:%S+05:30")
        out.to_csv(path, index=False)
        return clean(df)
    return clean(pd.read_csv(path))


def train() -> dict:
    df = build_features(load_dataset()).dropna(subset=FEATURES + [TARGET])
    df = df.reset_index(drop=True)
    n = len(df)
    i_val, i_test = int(n * 0.70), int(n * 0.85)
    train_df, val_df, test_df = df.iloc[:i_val], df.iloc[i_val:i_test], df.iloc[i_test:]

    Xtr, ytr = train_df[FEATURES], train_df[TARGET].to_numpy()
    Xval, yval = val_df[FEATURES], val_df[TARGET].to_numpy()
    Xte, yte = test_df[FEATURES], test_df[TARGET].to_numpy()

    candidates: dict[str, object] = {}
    # 1) seasonal-naive baseline: same interval yesterday
    naive_pred = test_df["lag_96"].to_numpy()
    results = [{"name": "seasonal_naive_lag96", **metrics(yte, naive_pred)}]

    # 2) ExtraTrees
    et = ExtraTreesRegressor(n_estimators=250, max_depth=None, min_samples_leaf=2,
                             n_jobs=2, random_state=SEED)
    et.fit(Xtr, ytr)
    candidates["extra_trees"] = et
    results.append({"name": "extra_trees", **metrics(yte, et.predict(Xte))})

    # 3) LightGBM (preferred)
    import lightgbm as lgb
    lgbm = lgb.LGBMRegressor(n_estimators=350, learning_rate=0.05,
                             num_leaves=31, min_child_samples=20,
                             subsample=0.9, colsample_bytree=0.9,
                             n_jobs=2, random_state=SEED, verbose=-1)
    lgbm.fit(Xtr, ytr, eval_set=[(Xval, yval)],
             callbacks=[lgb.early_stopping(40, verbose=False)])
    candidates["lightgbm"] = lgbm
    results.append({"name": "lightgbm", **metrics(yte, lgbm.predict(Xte))})

    # selection: lowest RMSE, tie-break higher peak recall (naive excluded
    # unless it somehow wins on both)
    ranked = sorted(results, key=lambda r: (r["rmse"], -r["peak_recall"]))
    selected_name = ranked[0]["name"]
    if selected_name == "seasonal_naive_lag96":
        selected_name = ranked[1]["name"]
    model = candidates[selected_name]
    version = MODEL_VERSION if selected_name == "lightgbm" \
        else f"peakguard-{selected_name}-v1.0.0"

    # residual sigma on validation (for uncertainty band + risk probability)
    val_pred = model.predict(Xval)
    residual_std = float(np.std(yval - val_pred))

    # explainability: permutation importance on a validation sample
    # (SHAP not installed - documented fallback)
    sample = val_df.sample(min(2000, len(val_df)), random_state=SEED)
    perm = permutation_importance(model, sample[FEATURES],
                                  sample[TARGET], n_repeats=3,
                                  random_state=SEED, n_jobs=2)
    importance = sorted(
        [{"feature": f, "importance": round(float(v), 4)}
         for f, v in zip(FEATURES, perm.importances_mean)],
        key=lambda d: -d["importance"])

    # backtest: daily peaks in test period (one-step-ahead predictions)
    test_pred = model.predict(Xte)
    bt = test_df[["timestamp"]].copy()
    bt["actual"] = yte
    bt["pred"] = test_pred
    bt["date"] = bt["timestamp"].dt.date
    backtest = []
    for date, grp in bt.groupby("date"):
        a, p = float(grp["actual"].max()), float(grp["pred"].max())
        if a > PEAK_THRESHOLD_KVA or len(backtest) < 5:
            backtest.append({
                "date": str(date), "actual_peak_kva": round(a, 1),
                "predicted_peak_kva": round(p, 1),
                "error_kva": round(p - a, 1),
                "detected": bool(p > PEAK_THRESHOLD_KVA)})
    backtest = backtest[-30:]

    # anomaly detection: IsolationForest on test-period load features
    iso_X = test_df[["load_kva", "load_kw", "power_factor",
                     "production_level_pct", "temperature_c"]].to_numpy()
    iso = IsolationForest(n_estimators=150, contamination=0.005,
                          random_state=SEED, n_jobs=2)
    flags = iso.fit_predict(iso_X) == -1
    examples = []
    for (_, row) in test_df[flags].head(8).iterrows():
        examples.append({
            "timestamp": row["timestamp"].strftime("%Y-%m-%dT%H:%M:%S+05:30"),
            "load_kva": round(float(row["load_kva"]), 1),
            "reason": "IsolationForest outlier vs load/PF/production/temperature pattern"})
    anomaly_summary = {"method": "IsolationForest (contamination=0.005) on test period",
                       "count": int(flags.sum()), "examples": examples}

    def ts_str(s: pd.Series) -> str:
        return s.iloc[0].strftime("%Y-%m-%dT%H:%M:%S+05:30")

    def ts_end(s: pd.Series) -> str:
        return s.iloc[-1].strftime("%Y-%m-%dT%H:%M:%S+05:30")

    payload = {
        "model_version": version,
        "trained_at": datetime.now(timezone.utc).astimezone().isoformat(),
        "explainability_method": "permutation_importance (SHAP not installed; documented fallback)",
        "split": {
            "train_start": ts_str(train_df["timestamp"]),
            "train_end": ts_end(train_df["timestamp"]),
            "validation_start": ts_str(val_df["timestamp"]),
            "validation_end": ts_end(val_df["timestamp"]),
            "test_start": ts_str(test_df["timestamp"]),
            "test_end": ts_end(test_df["timestamp"]),
            "strategy": "chronological 70/15/15 time-based split; no shuffling",
        },
        "models": results,
        "selected_model": selected_name,
        "feature_importance": importance,
        "backtest": backtest,
        "anomaly_summary": anomaly_summary,
        "residual_std_kva": round(residual_std, 2),
        "peak_threshold_kva": PEAK_THRESHOLD_KVA,
        "limitations": [
            "Trained on synthetic data only; not validated on real meter data.",
            "One-step-ahead test metrics; recursive 24h/7d forecasts accumulate error.",
            "Future weather/production in recursive forecast carried from same interval last week.",
            "Tariff values are editable demo assumptions, not official TANGEDCO/TNERC rates.",
            "Peak-risk probability is a logistic calibration on predicted load vs threshold using validation residual std, not a trained classifier.",
        ],
    }

    models_dir = BACKEND / "models"
    models_dir.mkdir(parents=True, exist_ok=True)
    with open(models_dir / "model.pkl", "wb") as fh:
        pickle.dump({"model": model, "features": FEATURES,
                     "model_version": version,
                     "residual_std_kva": residual_std}, fh)
    # Raw booster for slim serverless inference (no scikit-learn needed);
    # remove any stale booster if a non-LightGBM model won this run.
    booster_path = models_dir / "model.txt"
    if hasattr(model, "booster_"):
        model.booster_.save_model(str(booster_path))
    elif booster_path.exists():
        booster_path.unlink()
    (models_dir / "metrics.json").write_text(json.dumps(payload, indent=2))
    (models_dir / "features.json").write_text(json.dumps(
        {"features": FEATURES, "target": TARGET, "model_version": version}, indent=2))
    # local JSON experiment log (MLflow fallback, documented)
    log_path = models_dir / "experiment_log.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else []
    log.append({"trained_at": payload["trained_at"], "model_version": version,
                "selected_model": selected_name, "models": results})
    log_path.write_text(json.dumps(log, indent=2))

    # DuckDB store: raw dataset + engineered features
    try:
        import duckdb
        raw = load_dataset()
        con = duckdb.connect(str(BACKEND / "data" / "peakguard.duckdb"))
        con.register("raw_df", raw)
        con.execute("CREATE OR REPLACE TABLE factory_load AS SELECT * FROM raw_df")
        feat = df[["timestamp", TARGET] + FEATURES]
        con.register("feat_df", feat)
        con.execute("CREATE OR REPLACE TABLE features AS SELECT * FROM feat_df")
        con.close()
        payload["duckdb"] = "stored factory_load + features tables"
    except Exception as exc:  # documented fallback, never fatal
        payload["duckdb"] = f"unavailable: {exc}"
    (models_dir / "metrics.json").write_text(json.dumps(payload, indent=2))
    print(json.dumps({k: payload[k] for k in
                      ("model_version", "selected_model", "models",
                       "residual_std_kva", "duckdb")}, indent=2))
    print("split:", payload["split"])
    print("anomalies:", anomaly_summary["count"],
          "backtest days:", len(backtest))
    return payload


if __name__ == "__main__":
    train()
