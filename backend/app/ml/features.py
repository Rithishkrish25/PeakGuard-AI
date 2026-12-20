"""Feature engineering with strict leakage prevention.

Every load-derived feature at time t uses only observations < t:
lags are >=1 step, rolling windows are computed on shift(1) series.
Exogenous features (calendar, weather, production, machine starts) are
treated as known/planned at forecast time; in recursive forecasting they
are carried from the same interval one week earlier.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

GROUPS = ["compressors", "motors", "looms", "chillers", "pumps", "others"]
START_COL = {"compressors": "compressor_start", "motors": "motor_start",
             "looms": "loom_start", "chillers": "chiller_start",
             "pumps": "pump_start", "others": "others_start"}
TARGET = "load_kva"

FEATURES = (
    ["lag_1", "lag_4", "lag_96", "lag_672",
     "roll_mean_4", "roll_mean_96", "roll_max_96", "roll_mean_672",
     "hour", "dow", "month", "is_weekend_f", "is_holiday_f",
     "planned_maintenance_f", "hour_sin", "hour_cos", "dow_sin", "dow_cos",
     "month_sin", "month_cos", "shift_code",
     "temperature_c", "humidity_pct", "production_level_pct",
     "power_factor_lag1"]
    + [f"{g}_kw_lag1" for g in GROUPS]
    + [f"steps_since_{g}_start" for g in GROUPS]
    + [f"{START_COL[g]}" for g in GROUPS]
)


def clean(df: pd.DataFrame) -> pd.DataFrame:
    """Sort, de-duplicate, interpolate small missing gaps (time-ordered)."""
    df = df.copy()
    df["timestamp"] = pd.to_datetime(df["timestamp"], utc=True).dt.tz_convert("Asia/Kolkata")
    df = df.sort_values("timestamp").drop_duplicates("timestamp").reset_index(drop=True)
    numeric = df.select_dtypes(include=[np.number]).columns
    df[numeric] = df[numeric].interpolate(limit=8, limit_direction="both")
    df[numeric] = df[numeric].ffill().bfill()
    return df


def _steps_since(flag: pd.Series, cap: int = 96) -> pd.Series:
    idx = np.arange(len(flag))
    last = np.maximum.accumulate(np.where(flag.to_numpy() > 0, idx, -10**9))
    return pd.Series(np.clip(idx - last, 0, cap), index=flag.index, dtype=float)


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    ts = df["timestamp"]
    y = df[TARGET]
    df["lag_1"] = y.shift(1)
    df["lag_4"] = y.shift(4)
    df["lag_96"] = y.shift(96)
    df["lag_672"] = y.shift(672)
    shifted = y.shift(1)  # leakage guard: rolling never sees current row
    df["roll_mean_4"] = shifted.rolling(4).mean()
    df["roll_mean_96"] = shifted.rolling(96).mean()
    df["roll_max_96"] = shifted.rolling(96).max()
    df["roll_mean_672"] = shifted.rolling(672).mean()
    df["hour"] = ts.dt.hour + ts.dt.minute / 60.0
    df["dow"] = ts.dt.day_of_week
    df["month"] = ts.dt.month
    df["is_weekend_f"] = df["is_weekend"].astype(float)
    df["is_holiday_f"] = df["is_holiday"].astype(float)
    df["planned_maintenance_f"] = df["planned_maintenance"].astype(float)
    df["hour_sin"] = np.sin(2 * np.pi * df["hour"] / 24)
    df["hour_cos"] = np.cos(2 * np.pi * df["hour"] / 24)
    df["dow_sin"] = np.sin(2 * np.pi * df["dow"] / 7)
    df["dow_cos"] = np.cos(2 * np.pi * df["dow"] / 7)
    df["month_sin"] = np.sin(2 * np.pi * df["month"] / 12)
    df["month_cos"] = np.cos(2 * np.pi * df["month"] / 12)
    df["shift_code"] = df["shift"].map({"A": 0, "B": 1, "C": 2}).fillna(2)
    df["power_factor_lag1"] = df["power_factor"].shift(1)
    for g in GROUPS:
        df[f"{g}_kw_lag1"] = df[f"{g}_kw"].shift(1)
        df[f"steps_since_{g}_start"] = _steps_since(df[START_COL[g]].fillna(0))
    return df
