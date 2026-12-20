"""Forecasting, peak-risk, recommendation and what-if logic.

Forecast: recursive multi-step. Future exogenous inputs (weather,
production, machine-group loads, start flags) are carried from the same
interval one week earlier; calendar/shift are computed exactly.
Uncertainty: 80% band = pred +/- 1.28 * sigma * sqrt(1 + step/96),
sigma = validation residual std.
Peak-risk probability: logistic((pred - threshold) / sigma).
"""
from __future__ import annotations

import json
import math
import os
import pickle
from pathlib import Path

import numpy as np
import pandas as pd

from app.ml.features import FEATURES, GROUPS, START_COL, build_features, clean

BACKEND = Path(__file__).resolve().parents[1]
GROUP_NAMES = {"compressors": "Air Compressors", "motors": "Motors & Drives",
               "looms": "Looms", "chillers": "Chillers / HVAC",
               "pumps": "Pumps", "others": "Others / Utilities"}
# fraction of group load that is deferrable / staggerable (demo assumption)
DEFERRABLE = {"compressors": 0.38, "motors": 0.15, "looms": 0.22,
              "chillers": 0.32, "pumps": 0.45, "others": 0.20}
ACTIONS = {
    "compressors": ("Stagger compressor starts",
                    "Delay one compressor start so it does not overlap the loom/chiller peak; air receiver buffer covers the gap."),
    "chillers": ("Pre-cool, then delay chiller restart",
                 "Pre-cool the shed 30 min early, then hold chiller restart until the peak window passes."),
    "pumps": ("Shift pump run out of peak window",
              "Move pump duty to the next low-load interval; tank level buffer absorbs the delay."),
    "looms": ("Delay loom batch start",
              "Hold the next loom batch start until after the predicted peak; small WIP delay."),
    "motors": ("Sequence motor starts",
               "Start large motors one at a time with 5-minute gaps instead of together."),
    "others": ("Shed non-critical utilities",
               "Switch off non-critical utility loads during the peak window."),
}


def _preload_libgomp() -> None:
    """LightGBM's wheel links libgomp.so.1, absent from the Vercel
    Python runtime (OSError on import). The Vercel entrypoint ships a
    copy (from the scikit-learn wheel) under assets/ and reassembles
    it to /tmp; preload it so the loader resolves LightGBM's
    dependency. No-op where a system libgomp already exists."""
    import ctypes
    import glob
    import sys
    try:
        ctypes.CDLL("libgomp.so.1", mode=ctypes.RTLD_GLOBAL)
        return
    except OSError:
        pass
    shipped = os.environ.get("PEAKGUARD_LIBGOMP",
                             "/tmp/peakguard-assets/libgomp.so.1")
    if Path(shipped).exists():
        ctypes.CDLL(shipped, mode=ctypes.RTLD_GLOBAL)
        return
    for base in sys.path:
        for pattern in ("scikit_learn.libs/libgomp*.so*",
                        "sklearn/.libs/libgomp*.so*"):
            for candidate in sorted(glob.glob(str(Path(base) / pattern))):
                ctypes.CDLL(candidate, mode=ctypes.RTLD_GLOBAL)
                return


def load_tariff() -> dict:
    return json.loads((BACKEND / "app" / "tariff.json").read_text())


class PeakGuardService:
    def __init__(self) -> None:
        self.reload()

    def reload(self) -> None:
        # PEAKGUARD_ASSET_DIR lets the Vercel entrypoint point at assets
        # reassembled under /tmp (see api/index.py); unset locally/Docker.
        asset_root = Path(os.environ.get("PEAKGUARD_ASSET_DIR", BACKEND))
        data_path = asset_root / "data" / "synthetic_factory_load.csv"
        self.df = clean(pd.read_csv(data_path))
        self.metrics = json.loads((BACKEND / "models" / "metrics.json").read_text())
        booster_path = asset_root / "models" / "model.txt"
        if not booster_path.exists():
            booster_path = BACKEND / "models" / "model.txt"
        if booster_path.exists():
            # Raw LightGBM booster: identical predictions to the sklearn
            # wrapper in model.pkl, without unpickling it.
            _preload_libgomp()
            import lightgbm as lgb
            self.model = lgb.Booster(model_file=str(booster_path))
            self.model_version = self.metrics["model_version"]
            self.residual_std = float(self.metrics["residual_std_kva"])
        else:
            with open(BACKEND / "models" / "model.pkl", "rb") as fh:
                bundle = pickle.load(fh)
            self.model = bundle["model"]
            self.model_version = bundle["model_version"]
            self.residual_std = float(bundle["residual_std_kva"])
        self.tariff = load_tariff()
        self._forecast_cache: dict[int, list[dict]] = {}

    # ---------- helpers ----------
    @property
    def contract_kva(self) -> float:
        return float(self.df["contract_demand_kva"].iloc[-1])

    @property
    def threshold_kva(self) -> float:
        return 0.90 * self.contract_kva

    def risk_probability(self, pred_kva: float) -> float:
        z = (pred_kva - self.threshold_kva) / max(self.residual_std, 1.0)
        return float(1.0 / (1.0 + math.exp(-z)))

    @staticmethod
    def risk_level(prob: float, pred_kva: float, contract: float) -> str:
        if pred_kva >= contract:
            return "critical"
        if prob >= 0.55:
            return "high"
        if prob >= 0.25:
            return "moderate"
        return "low"


    def _feature_row(self, hist: pd.DataFrame) -> pd.DataFrame:
        """Single-row features for the last (to-predict) row of hist.
        Equivalent to build_features(hist).iloc[[-1]] (unit-tested), but
        O(window) numpy instead of rebuilding the whole frame each step."""
        y = hist["load_kva"].to_numpy(dtype=float)
        cur = hist.iloc[-1]
        ts = cur["timestamp"]
        hour = ts.hour + ts.minute / 60.0
        row = {
            "lag_1": y[-2], "lag_4": y[-5], "lag_96": y[-97],
            "lag_672": y[-673],
            "roll_mean_4": y[-5:-1].mean(),
            "roll_mean_96": y[-97:-1].mean(),
            "roll_max_96": y[-97:-1].max(),
            "roll_mean_672": y[-673:-1].mean(),
            "hour": hour, "dow": ts.dayofweek, "month": ts.month,
            "is_weekend_f": float(cur["is_weekend"]),
            "is_holiday_f": float(cur["is_holiday"]),
            "planned_maintenance_f": float(cur["planned_maintenance"]),
            "hour_sin": math.sin(2 * math.pi * hour / 24),
            "hour_cos": math.cos(2 * math.pi * hour / 24),
            "dow_sin": math.sin(2 * math.pi * ts.dayofweek / 7),
            "dow_cos": math.cos(2 * math.pi * ts.dayofweek / 7),
            "month_sin": math.sin(2 * math.pi * ts.month / 12),
            "month_cos": math.cos(2 * math.pi * ts.month / 12),
            "shift_code": {"A": 0, "B": 1, "C": 2}[cur["shift"]],
            "temperature_c": float(cur["temperature_c"]),
            "humidity_pct": float(cur["humidity_pct"]),
            "production_level_pct": float(cur["production_level_pct"]),
            "power_factor_lag1": float(hist["power_factor"].iloc[-2]),
        }
        for g in GROUPS:
            row[f"{g}_kw_lag1"] = float(hist[f"{g}_kw"].iloc[-2])
            flags = hist[START_COL[g]].to_numpy()
            idx = np.flatnonzero(flags > 0)
            row[f"steps_since_{g}_start"] = float(
                min(len(hist) - 1 - idx[-1], 96)) if len(idx) else 96.0
            row[START_COL[g]] = float(cur[START_COL[g]])
        return pd.DataFrame([row])[FEATURES]

    # ---------- recursive forecast ----------
    def forecast_future(self, steps: int) -> list[dict]:
        if steps in self._forecast_cache:
            return self._forecast_cache[steps]
        hist = self.df.tail(900).copy().reset_index(drop=True)
        points: list[dict] = []
        for step in range(1, steps + 1):
            last_ts = hist["timestamp"].iloc[-1]
            ts = last_ts + pd.Timedelta(minutes=15)
            # exogenous carried from same interval last week
            src_idx = len(hist) - 672 if len(hist) >= 672 else 0
            # skip holiday/maintenance source days so a normal forecast day
            # does not inherit shutdown-level exogenous inputs
            while src_idx >= 96 and (bool(hist.iloc[src_idx]["is_holiday"])
                                     or bool(hist.iloc[src_idx]["planned_maintenance"])):
                src_idx -= 96
            src = hist.iloc[src_idx]
            row = {c: src[c] for c in hist.columns}
            row["timestamp"] = ts
            hour = ts.hour
            row["shift"] = "A" if 6 <= hour < 14 else ("B" if 14 <= hour < 22 else "C")
            row["is_weekend"] = ts.dayofweek >= 5
            row["is_holiday"] = False
            row["planned_maintenance"] = False
            row["load_kva"] = np.nan  # to be predicted; features use lags only
            row["load_kw"] = np.nan
            hist = pd.concat([hist, pd.DataFrame([row])], ignore_index=True)
            x = self._feature_row(hist)
            pred = float(self.model.predict(x)[0])
            pred = max(pred, 50.0)
            hist.loc[hist.index[-1], "load_kva"] = pred
            hist.loc[hist.index[-1], "load_kw"] = pred * float(src["power_factor"])
            sigma = self.residual_std * math.sqrt(1 + step / 96)
            points.append({
                "timestamp": ts, "predicted_kva": pred,
                "lower_kva": max(pred - 1.28 * sigma, 0.0),
                "upper_kva": pred + 1.28 * sigma,
                "peak_risk_probability": self.risk_probability(pred),
                "groups_kw": {g: float(src[f"{g}_kw"]) for g in GROUPS},
                "production_level_pct": float(src["production_level_pct"]),
                "temperature_c": float(src["temperature_c"]),
            })
        self._forecast_cache[steps] = points
        return points

    def forecast_response(self, horizon: str) -> dict:
        steps = 96 if horizon == "24h" else 672
        future = self.forecast_future(steps)
        past = self.df.tail(96)
        points = []
        for _, r in past.iterrows():
            points.append({
                "timestamp": fmt_ts(r["timestamp"]),
                "actual_kva": round(float(r["load_kva"]), 1),
                "predicted_kva": round(float(r["load_kva"]), 1),
                "lower_kva": round(float(r["load_kva"]), 1),
                "upper_kva": round(float(r["load_kva"]), 1),
                "peak_risk_probability": round(
                    self.risk_probability(float(r["load_kva"])), 3),
                "is_peak_marker": bool(r["load_kva"] > self.threshold_kva),
            })
        peak = max(future, key=lambda p: p["predicted_kva"])
        for p in future:
            points.append({
                "timestamp": fmt_ts(p["timestamp"]), "actual_kva": None,
                "predicted_kva": round(p["predicted_kva"], 1),
                "lower_kva": round(p["lower_kva"], 1),
                "upper_kva": round(p["upper_kva"], 1),
                "peak_risk_probability": round(p["peak_risk_probability"], 3),
                "is_peak_marker": p is peak,
            })
        return {
            "horizon": horizon,
            "generated_at": fmt_ts(pd.Timestamp.now(tz="Asia/Kolkata")),
            "model_version": self.model_version,
            "points": points,
            "summary": {
                "predicted_peak_kva": round(peak["predicted_kva"], 1),
                "predicted_peak_time": fmt_ts(peak["timestamp"]),
                "contract_demand_kva": self.contract_kva,
            },
        }

    # ---------- peak-risk intervals ----------
    def peak_risk(self) -> dict:
        future = self.forecast_future(672)  # scan next 7 days for risk windows
        intervals, current = [], []
        for p in future + [None]:
            if p is not None and (p["predicted_kva"] > 0.85 * self.contract_kva
                                  or p["peak_risk_probability"] > 0.35):
                current.append(p)
            elif current:
                intervals.append(self._interval(current))
                current = []
        return {"threshold_kva": round(self.threshold_kva, 1),
                "intervals": intervals[:14]}

    def _interval(self, pts: list[dict]) -> dict:
        peak = max(pts, key=lambda p: p["predicted_kva"])
        groups = sorted(peak["groups_kw"].items(), key=lambda kv: -kv[1])
        top = [g for g, _ in groups[:3]]
        causes = [f"{GROUP_NAMES[g]} load {kw:.0f} kW at peak interval"
                  for g, kw in groups[:3]]
        if peak["production_level_pct"] > 85:
            causes.append(f"Production at {peak['production_level_pct']:.0f}%")
        if peak["temperature_c"] > 34:
            causes.append(f"High temperature {peak['temperature_c']:.0f}°C driving chiller load")
        start, end = pts[0]["timestamp"], pts[-1]["timestamp"] + pd.Timedelta(minutes=15)
        names = ", ".join(GROUP_NAMES[g].split(" /")[0].lower() for g in top)
        alert = (f"High peak risk between {start.strftime('%-I:%M')}–"
                 f"{end.strftime('%-I:%M %p')} because {names} loads overlap.")
        return {
            "start": fmt_ts(start), "end": fmt_ts(end),
            "predicted_peak_kva": round(peak["predicted_kva"], 1),
            "risk_probability": round(max(p["peak_risk_probability"] for p in pts), 3),
            "causes": causes, "machine_groups": top,
            "recommended_action": ACTIONS[top[0]][0],
            "alert_text": alert,
        }

    # ---------- recommendations ----------
    def _reduction_kva(self, group: str, group_kw: float, delay_minutes: int,
                       pf: float) -> float:
        """Simulated peak reduction from delaying a group start: deferrable
        share x delay effectiveness (saturates ~60 min)."""
        effectiveness = min(delay_minutes / 60.0, 1.0) * 0.85
        return group_kw * DEFERRABLE[group] * effectiveness / max(pf, 0.5)

    def recommendations(self) -> dict:
        future = self.forecast_future(96)
        peak = max(future, key=lambda p: p["predicted_kva"])
        pf = float(self.df["power_factor"].iloc[-1])
        demand_charge = self.tariff["demand_charge_inr_per_kva_month"]
        recs = []
        for group in ["compressors", "chillers", "pumps", "looms", "motors"]:
            delay = 30 if group in ("compressors", "chillers") else 45
            reduction = self._reduction_kva(group, peak["groups_kw"][group], delay, pf)
            if reduction < 3:
                continue
            title, tradeoff = ACTIONS[group]
            recs.append({
                "id": f"rec-{group}", "title": title, "machine_group": group,
                "action": f"Delay {GROUP_NAMES[group]} start by {delay} minutes "
                          f"around {peak['timestamp'].strftime('%-I:%M %p')}",
                "delay_minutes": delay,
                "peak_reduction_kva": round(reduction, 1),
                "monthly_saving_inr": round(reduction * demand_charge, 0),
                "tradeoff": tradeoff + " Saving applies only if this peak would "
                            "otherwise set the monthly recorded maximum demand.",
                "confidence": round(min(0.55 + reduction / 200, 0.92), 2),
            })
        recs.sort(key=lambda r: -r["monthly_saving_inr"])
        # combined effect is sub-additive (overlapping windows): 70% factor
        total_reduction = sum(r["peak_reduction_kva"] for r in recs) * 0.70
        return {
            "recommendations": recs,
            "baseline_peak_kva": round(peak["predicted_kva"], 1),
            "optimised_peak_kva": round(peak["predicted_kva"] - total_reduction, 1),
            "total_monthly_saving_inr": round(total_reduction * demand_charge, 0),
        }

    # ---------- what-if ----------
    def what_if(self, body: dict) -> dict:
        group = body["machine_group"]
        if group not in GROUPS:
            group = "compressors"
        delay = int(body.get("delay_minutes", 30))
        production = float(body.get("production_level_pct", 90))
        temperature = float(body.get("temperature_c", 34))
        contract = float(body.get("contract_demand_kva", self.contract_kva))
        demand_charge = float(body.get("demand_charge_inr_per_kva",
                                       self.tariff["demand_charge_inr_per_kva_month"]))
        future = self.forecast_future(96)
        peak = max(future, key=lambda p: p["predicted_kva"])
        peak_idx = future.index(peak)
        pf = float(self.df["power_factor"].iloc[-1])
        # scale baseline for production/temperature vs forecast assumptions
        prod_scale = 0.55 + 0.45 * (production / max(peak["production_level_pct"], 1))
        temp_scale = 1 + max(temperature - peak["temperature_c"], -5) * 0.006
        baseline_peak = peak["predicted_kva"] * prod_scale * temp_scale
        group_kw = peak["groups_kw"][group] * prod_scale
        if group == "chillers":
            group_kw *= temp_scale
        reduction = self._reduction_kva(group, group_kw, delay, pf)
        reduction = min(reduction, baseline_peak * 0.35)
        simulated_peak = baseline_peak - reduction
        points = []
        width = max(delay / 15.0, 1.0)
        for i, p in enumerate(future):
            base = p["predicted_kva"] * prod_scale * temp_scale
            shape = math.exp(-0.5 * ((i - peak_idx) / width) ** 2)
            points.append({
                "timestamp": fmt_ts(p["timestamp"]),
                "baseline_kva": round(base, 1),
                "simulated_kva": round(base - reduction * shape, 1),
            })
        prob = 1 / (1 + math.exp(-(simulated_peak - 0.9 * contract)
                                  / max(self.residual_std, 1)))
        return {
            "baseline_peak_kva": round(baseline_peak, 1),
            "simulated_peak_kva": round(simulated_peak, 1),
            "peak_reduction_kva": round(reduction, 1),
            "monthly_saving_inr": round(reduction * demand_charge, 0),
            "risk_level": self.risk_level(prob, simulated_peak, contract),
            "explanation": (
                f"Delaying {GROUP_NAMES[group]} by {delay} minutes removes "
                f"~{reduction:.0f} kVA from the predicted peak "
                f"({baseline_peak:.0f} → {simulated_peak:.0f} kVA) at "
                f"{production:.0f}% production and {temperature:.0f}°C. "
                f"Estimated demand-charge saving ₹{reduction * demand_charge:,.0f}/month "
                f"at ₹{demand_charge:.0f}/kVA/month (demo tariff), only if this "
                f"peak would otherwise set the monthly recorded maximum demand."),
            "points": points,
        }


def fmt_ts(ts) -> str:
    return pd.Timestamp(ts).strftime("%Y-%m-%dT%H:%M:%S+05:30")
