"""Synthetic Tamil Nadu textile-mill load generator (seed 42).

SYNTHETIC DATA ONLY - not meter data from any real factory.
Run:  python -m app.data_gen   (from backend/)
"""
from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pandas as pd

SEED = 42
CONTRACT_DEMAND_KVA = 1000.0
# Illustrative holiday dates (demo calendar, not an official gazette list)
HOLIDAYS = {
    "2025-01-01", "2025-01-14", "2025-01-15", "2025-01-26", "2025-04-14",
    "2025-05-01", "2025-08-15", "2025-08-27", "2025-10-01", "2025-10-02",
    "2025-10-20", "2025-10-21", "2025-12-25",
}
GROUPS = ["compressors", "motors", "looms", "chillers", "pumps", "others"]


def _hourly_profile(hour: np.ndarray, minute: np.ndarray) -> np.ndarray:
    """Base mill activity factor by time of day (shift ramps, lunch dip,
    evening overlap)."""
    t = hour + minute / 60.0
    # anchor points (hour, factor)
    anchors_t = np.array([0, 5, 5.75, 6.5, 8, 10, 12, 12.5, 13.5, 14.5, 17,
                          18.5, 20, 21.5, 22.5, 24])
    anchors_v = np.array([0.42, 0.40, 0.55, 0.78, 0.95, 1.00, 0.97, 0.78,
                          0.90, 1.00, 0.98, 1.02, 0.95, 0.72, 0.50, 0.42])
    return np.interp(t, anchors_t, anchors_v)


def generate(seed: int = SEED) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    ts = pd.date_range("2025-01-01 00:00", "2025-12-31 23:45",
                       freq="15min", tz="Asia/Kolkata")
    n = len(ts)
    hour = ts.hour.to_numpy()
    minute = ts.minute.to_numpy()
    dow = ts.day_of_week.to_numpy()          # Mon=0 .. Sun=6
    month = ts.month.to_numpy()
    date_str = ts.strftime("%Y-%m-%d").to_numpy()

    is_weekend = (dow >= 5).astype(int)
    is_holiday = np.array([d in HOLIDAYS for d in date_str], dtype=int)

    # Planned maintenance: ~14 scattered days (not Sundays/holidays)
    unique_days = pd.unique(ts.date)
    maint_days = set(rng.choice(
        [d for d in unique_days if d.weekday() < 5 and str(d) not in HOLIDAYS],
        size=14, replace=False).tolist())
    planned_maintenance = np.array([d in maint_days for d in ts.date], dtype=bool)

    # --- weather: Tamil Nadu seasonal + diurnal ---
    seasonal_temp = 29.5 + 3.8 * np.sin((month - 3.2) / 12 * 2 * np.pi)
    diurnal = 3.2 * np.sin((hour + minute / 60 - 9) / 24 * 2 * np.pi)
    temperature_c = np.clip(seasonal_temp + diurnal + rng.normal(0, 1.1, n), 20, 43)
    monsoon = np.isin(month, [6, 7, 8, 9, 10, 11])
    humidity_pct = np.clip(
        58 + np.where(monsoon, 16, 0) - 0.7 * diurnal + rng.normal(0, 6, n), 30, 97)
    weather_condition = np.where(
        humidity_pct > 88, "rain",
        np.where(humidity_pct > 75, "humid",
                 np.where(temperature_c > 36, "hot", "clear")))

    # --- production level ---
    activity = _hourly_profile(hour, minute)
    day_factor = np.where(dow == 6, 0.32, np.where(dow == 5, 0.74, 1.0))
    day_factor = np.where(is_holiday == 1, 0.30, day_factor)
    day_factor = np.where(planned_maintenance, 0.42, day_factor)
    # slow weekly production drift (order-book variation)
    day_index = (ts.day_of_year.to_numpy() - 1)
    drift = 1.0 + 0.07 * np.sin(day_index / 23.0) + rng.normal(0, 0.02, n)
    production_level_pct = np.clip(
        100 * activity * day_factor * drift + rng.normal(0, 3, n), 5, 100)

    # --- machine-start events: shift starts (06:00/14:00/22:00) + random ---
    shift_start = np.isin(hour, [6, 14, 22]) & (minute == 0)
    starts: dict[str, np.ndarray] = {}
    for g in GROUPS:
        p = np.where(shift_start, 0.75, 0.015) * np.clip(day_factor, 0.2, 1)
        starts[g] = (rng.random(n) < p).astype(int)
    # compressor/chiller often restart after lunch
    lunch_restart = (hour == 13) & (minute == 30)
    for g in ("compressors", "chillers", "looms"):
        starts[g] = np.maximum(
            starts[g], ((rng.random(n) < 0.65) & lunch_restart).astype(int))

    def start_boost(flag: np.ndarray, magnitude: float, decay_steps: int = 3) -> np.ndarray:
        """Inrush/overlap boost decaying over the next few intervals."""
        boost = np.zeros(n)
        idx = np.flatnonzero(flag)
        for k in range(decay_steps):
            j = idx + k
            j = j[j < n]
            boost[j] += magnitude * (0.55 ** k)
        return boost

    # --- machine-group loads (kW) ---
    prod = production_level_pct / 100.0
    summer = np.isin(month, [4, 5, 6])
    chiller_season = np.where(summer, 1.38, np.where(np.isin(month, [3, 7]), 1.18, 0.92))
    chiller_temp = np.clip(0.55 + 0.022 * (temperature_c - 26), 0.45, 1.25)

    base = {
        "compressors": 150 * (0.35 + 0.75 * prod),
        "motors": 140 * (0.30 + 0.80 * prod),
        "looms": 300 * (0.18 + 0.92 * prod),
        "chillers": 150 * chiller_season * chiller_temp * (0.35 + 0.70 * prod),
        "pumps": 70 * (0.40 + 0.65 * prod),
        "others": 60 * (0.45 + 0.55 * prod),
    }
    boost_mag = {"compressors": 55, "motors": 40, "looms": 60,
                 "chillers": 50, "pumps": 22, "others": 10}
    group_kw: dict[str, np.ndarray] = {}
    for g in GROUPS:
        noise = rng.normal(0, 0.035, n)
        vals = base[g] * (1 + noise) + start_boost(starts[g], boost_mag[g]) * day_factor
        group_kw[g] = np.clip(vals * 0.84, 2, None)  # scale to 1000 kVA contract

    load_kw = sum(group_kw.values())
    # occasional spikes / anomalies (~0.3%)
    anomaly = rng.random(n) < 0.003
    load_kw = load_kw * np.where(anomaly, rng.uniform(1.18, 1.42, n), 1.0)
    drop = rng.random(n) < 0.001
    load_kw = load_kw * np.where(drop, rng.uniform(0.55, 0.8, n), 1.0)

    power_factor = np.clip(0.925 + 0.03 * (prod - 0.6) + rng.normal(0, 0.016, n),
                           0.85, 0.98)
    load_kva = load_kw / power_factor
    voltage_v = np.clip(415 + rng.normal(0, 6, n) - 0.012 * (load_kva - 650), 385, 445)
    energy_kwh = load_kw * 0.25

    shift = np.where((hour >= 6) & (hour < 14), "A",
             np.where((hour >= 14) & (hour < 22), "B", "C"))

    df = pd.DataFrame({
        "timestamp": ts,
        "load_kw": load_kw.round(2),
        "load_kva": load_kva.round(2),
        "power_factor": power_factor.round(3),
        "voltage_v": voltage_v.round(1),
        "energy_kwh": energy_kwh.round(3),
        "contract_demand_kva": CONTRACT_DEMAND_KVA,
        "shift": shift,
        "production_level_pct": production_level_pct.round(1),
        **{f"{g}_kw": group_kw[g].round(2) for g in GROUPS},
        "planned_maintenance": planned_maintenance,
        "is_holiday": is_holiday.astype(bool),
        "is_weekend": is_weekend.astype(bool),
        "temperature_c": temperature_c.round(1),
        "humidity_pct": humidity_pct.round(1),
        "weather_condition": weather_condition,
        **{f"{g[:-1]}_start": starts[g] for g in GROUPS},
    })
    # fix start-flag names to contract spelling
    df = df.rename(columns={
        "compressor_start": "compressor_start", "motor_start": "motor_start",
        "loom_start": "loom_start", "chiller_start": "chiller_start",
        "pump_start": "pump_start", "other_start": "others_start",
    })
    # recorded max demand: running monthly maximum of load_kva
    df["recorded_max_demand_kva"] = (
        df.groupby(df["timestamp"].dt.tz_localize(None).dt.to_period("M"))["load_kva"]
          .cummax().round(2))

    # inject a small % of missing values (pipeline must handle); keep last
    # 2 days clean so the demo "now" is never missing
    for col, frac in [("load_kw", 0.002), ("load_kva", 0.002),
                      ("temperature_c", 0.003), ("humidity_pct", 0.003),
                      ("production_level_pct", 0.002)]:
        mask = (rng.random(n) < frac)
        mask[-192:] = False
        df.loc[mask, col] = np.nan

    cols = ["timestamp", "load_kw", "load_kva", "power_factor", "voltage_v",
            "energy_kwh", "contract_demand_kva", "recorded_max_demand_kva",
            "shift", "production_level_pct",
            "compressors_kw", "motors_kw", "looms_kw", "chillers_kw",
            "pumps_kw", "others_kw", "planned_maintenance", "is_holiday",
            "is_weekend", "temperature_c", "humidity_pct", "weather_condition",
            "compressor_start", "motor_start", "loom_start", "chiller_start",
            "pump_start", "others_start"]
    return df[cols]


def main() -> None:
    out = Path(__file__).resolve().parents[1] / "data" / "synthetic_factory_load.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    df = generate()
    df_out = df.copy()
    df_out["timestamp"] = df_out["timestamp"].dt.strftime("%Y-%m-%dT%H:%M:%S+05:30")
    df_out.to_csv(out, index=False)
    clean = df.dropna(subset=["load_kva"])
    print(f"wrote {out} rows={len(df)} "
          f"{df['timestamp'].min()} .. {df['timestamp'].max()}")
    print(clean["load_kva"].describe(
        percentiles=[0.5, 0.9, 0.95, 0.99]).round(1).to_string())
    print("intervals >900 kVA:", int((clean['load_kva'] > 900).sum()),
          " >1000:", int((clean['load_kva'] > 1000).sum()))


if __name__ == "__main__":
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    main()
