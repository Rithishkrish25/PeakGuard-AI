import numpy as np
import pandas as pd
from app.data_gen import generate
from app.ml.features import FEATURES, build_features, clean

def test_generated_schema():
    df = generate()
    assert len(df) == 35040
    for c in ["timestamp","load_kw","load_kva","power_factor","voltage_v",
              "energy_kwh","contract_demand_kva","recorded_max_demand_kva",
              "shift","production_level_pct","compressors_kw","motors_kw",
              "looms_kw","chillers_kw","pumps_kw","others_kw",
              "planned_maintenance","is_holiday","is_weekend","temperature_c",
              "humidity_pct","weather_condition","compressor_start",
              "motor_start","loom_start","chiller_start","pump_start"]:
        assert c in df.columns, c
    assert df["power_factor"].between(0.85, 0.98).all()

def test_no_leakage_rolling_shifted():
    df = clean(generate().head(2000))
    feat = build_features(df)
    # corrupt current row target; its own rolling/lag features must not move
    i = 1500
    before = feat.iloc[i][["lag_1","roll_mean_4","roll_mean_96","roll_max_96"]].copy()
    df2 = df.copy(); df2.loc[i, "load_kva"] = 99999.0
    after = build_features(df2).iloc[i][before.index]
    assert np.allclose(before.astype(float), after.astype(float))
    # lag_1 equals previous actual
    assert feat.iloc[i]["lag_1"] == df.iloc[i-1]["load_kva"]

def test_metrics_and_forecast_artifacts_exist():
    import json
    from pathlib import Path
    base = Path(__file__).resolve().parents[1]
    metrics = json.loads((base / "models" / "metrics.json").read_text())
    assert (base / "models" / "model.pkl").exists()
    assert (base / "models" / "features.json").exists()
    assert metrics["selected_model"] in ("lightgbm", "extra_trees")

def test_recursive_feature_row_matches_build_features():
    from app.service import PeakGuardService
    s = PeakGuardService()
    hist = s.df.tail(900).copy().reset_index(drop=True)
    row = {c: hist.iloc[-672][c] for c in hist.columns}
    row["timestamp"] = hist["timestamp"].iloc[-1] + pd.Timedelta(minutes=15)
    row["load_kva"] = np.nan
    hist2 = pd.concat([hist, pd.DataFrame([row])], ignore_index=True)
    a = s._feature_row(hist2).iloc[0].astype(float)
    b = build_features(hist2).iloc[-1][FEATURES].astype(float)
    assert float((a - b).abs().max()) == 0.0
