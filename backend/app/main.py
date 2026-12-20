"""PeakGuard AI FastAPI service. Synthetic demo data; demo tariff only."""
from __future__ import annotations

import io
import threading
import uuid

import pandas as pd
from fastapi import FastAPI, File, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, PlainTextResponse
from pydantic import BaseModel

from app.ml.features import GROUPS
from app.service import GROUP_NAMES, PeakGuardService, fmt_ts

app = FastAPI(title="PeakGuard AI", version="1.0.0",
              description="Electricity peak-demand forecasting for Indian "
                          "textile factories. Synthetic data; demo tariff "
                          "(not official TANGEDCO/TNERC rates).")
app.add_middleware(CORSMiddleware,
                   allow_origins=["http://localhost:3000",
                                  "http://localhost:3001",
                                  "http://127.0.0.1:3000",
                                  "http://127.0.0.1:3001"],
                   allow_origin_regex=r"https://.*\.vercel\.app",
                   allow_methods=["*"], allow_headers=["*"])

_service: PeakGuardService | None = None


def svc() -> PeakGuardService:
    global _service
    if _service is None:
        _service = PeakGuardService()
    return _service


class WhatIfRequest(BaseModel):
    machine_group: str
    delay_minutes: int = 30
    production_level_pct: float = 90
    temperature_c: float = 34
    contract_demand_kva: float = 1000
    demand_charge_inr_per_kva: float = 350
    energy_charge_inr_per_kwh: float = 7.5


@app.get("/health")
def health():
    s = svc()
    return {"status": "ok", "model_version": s.model_version,
            "data_rows": int(len(s.df)), "synthetic_data": True}


@app.get("/api/command-centre")
def command_centre():
    s = svc()
    last = s.df.iloc[-1]
    future = s.forecast_future(96)
    peak = max(future, key=lambda p: p["predicted_kva"])
    contract = s.contract_kva
    recorded = float(last["recorded_max_demand_kva"])
    current_kva = float(last["load_kva"])
    prob = s.risk_probability(peak["predicted_kva"])
    recs = s.recommendations()
    pf = float(last["power_factor"])
    # bill impact: extra demand charge if the predicted peak sets the
    # monthly recorded maximum above the 90%-of-contract threshold
    bill_impact = max(peak["predicted_kva"] - 0.90 * contract, 0) * \
        s.tariff["demand_charge_inr_per_kva_month"]
    total_kw = sum(float(last[f"{g}_kw"]) for g in GROUPS) or 1
    machine_groups = []
    for g in GROUPS:
        kw = float(last[f"{g}_kw"])
        machine_groups.append({
            "id": g, "name": GROUP_NAMES[g],
            "load_kw": round(kw, 1), "load_kva": round(kw / pf, 1),
            "status": "running" if kw > 25 else "idle",
            "peak_contribution_pct": round(
                100 * peak["groups_kw"][g] /
                max(sum(peak["groups_kw"].values()), 1), 1),
            "recommended_action": next(
                (r["title"] for r in recs["recommendations"]
                 if r["machine_group"] == g), "No action needed"),
        })
    return {
        "as_of": fmt_ts(last["timestamp"]),
        "current_load_kw": round(float(last["load_kw"]), 1),
        "current_load_kva": round(current_kva, 1),
        "power_factor": round(pf, 3),
        "contract_demand_kva": contract,
        "recorded_max_demand_kva": round(recorded, 1),
        "headroom_kva": round(contract - current_kva, 1),
        "headroom_pct": round(100 * (contract - current_kva) / contract, 1),
        "today_predicted_peak_kva": round(peak["predicted_kva"], 1),
        "today_predicted_peak_time": fmt_ts(peak["timestamp"]),
        "risk_level": s.risk_level(prob, peak["predicted_kva"], contract),
        "risk_probability": round(prob, 3),
        "estimated_bill_impact_inr": round(bill_impact, 0),
        "urgent_recommendations": recs["recommendations"][:3],
        "machine_groups": machine_groups,
        "tariff": {
            "demand_charge_inr_per_kva_month":
                s.tariff["demand_charge_inr_per_kva_month"],
            "energy_charge_inr_per_kwh": s.tariff["energy_charge_inr_per_kwh"],
            "peak_hour_charge_inr_per_kwh":
                s.tariff["peak_hour_charge_inr_per_kwh"],
            "penalty_note": s.tariff["penalty_note"],
            "disclaimer": s.tariff["disclaimer"],
        },
        "synthetic_data": True,
    }


@app.get("/api/forecast")
def forecast(horizon: str = Query("24h", pattern="^(24h|7d)$")):
    return svc().forecast_response(horizon)


@app.get("/api/peak-risk")
def peak_risk():
    return svc().peak_risk()


@app.get("/api/recommendations")
def recommendations():
    return svc().recommendations()


@app.post("/api/what-if")
def what_if(body: WhatIfRequest):
    return svc().what_if(body.model_dump())


@app.get("/api/model/performance")
def model_performance():
    m = svc().metrics
    return {k: m[k] for k in (
        "model_version", "trained_at", "explainability_method", "split",
        "models", "selected_model", "feature_importance", "backtest",
        "anomaly_summary", "limitations")}


@app.post("/api/data/upload")
async def upload(file: UploadFile = File(...)):
    raw = await file.read()
    issues: list[str] = []
    try:
        df = pd.read_csv(io.BytesIO(raw))
    except Exception as exc:
        return {"valid": False, "rows": 0, "columns": [],
                "issues": [f"Could not parse CSV: {exc}"],
                "quality": {"missing_pct": 0, "duplicate_timestamps": 0,
                            "date_range": None, "numeric_columns_ok": False},
                "preview": []}
    cols = [str(c) for c in df.columns]
    if "timestamp" not in cols:
        issues.append("Missing required column: timestamp")
    if "load_kw" not in cols and "load_kva" not in cols:
        issues.append("Missing required column: load_kw or load_kva")
    date_range, dup = None, 0
    if "timestamp" in cols:
        ts = pd.to_datetime(df["timestamp"], errors="coerce", utc=True)
        if ts.isna().any():
            issues.append(f"{int(ts.isna().sum())} unparseable timestamp values")
        dup = int(ts.duplicated().sum())
        if dup:
            issues.append(f"{dup} duplicate timestamps")
        if ts.notna().any():
            date_range = {"start": str(ts.min()), "end": str(ts.max())}
    numeric_ok = True
    for c in ("load_kw", "load_kva"):
        if c in cols and pd.to_numeric(df[c], errors="coerce").isna().mean() > 0.5:
            numeric_ok = False
            issues.append(f"Column {c} is mostly non-numeric")
    if len(df) < 96:
        issues.append("Fewer than 96 rows (one day of 15-min data); "
                      "forecasting needs at least several weeks")
    missing_pct = round(float(df.isna().mean().mean() * 100), 2) if len(df) else 0
    preview = df.head(5).astype(object).where(pd.notna(df.head(5)), None) \
        .to_dict("records")
    return {"valid": not issues, "rows": int(len(df)), "columns": cols,
            "issues": issues,
            "quality": {"missing_pct": missing_pct,
                        "duplicate_timestamps": dup,
                        "date_range": date_range,
                        "numeric_columns_ok": numeric_ok},
            "preview": preview}


@app.post("/api/data/retrain")
def retrain():
    job_id = uuid.uuid4().hex[:12]

    def _run():
        from app.ml.train import train
        train()
        global _service
        _service = PeakGuardService()

    threading.Thread(target=_run, daemon=True).start()
    return {"status": "queued",
            "message": "Retraining started in background on synthetic dataset; "
                       "poll /api/model/performance for the new trained_at.",
            "job_id": job_id}


@app.get("/api/alerts")
def alerts():
    s = svc()
    out = []
    for i, iv in enumerate(s.peak_risk()["intervals"]):
        out.append({"id": f"alert-peak-{i}", "timestamp": iv["start"],
                    "severity": "high" if iv["risk_probability"] > 0.55 else "moderate",
                    "title": "Predicted peak-risk window",
                    "message": iv["alert_text"] + f" Predicted peak "
                               f"{iv['predicted_peak_kva']:.0f} kVA.",
                    "status": "active"})
    for i, ex in enumerate(s.metrics["anomaly_summary"]["examples"][:3]):
        out.append({"id": f"alert-anomaly-{i}", "timestamp": ex["timestamp"],
                    "severity": "low", "title": "Load anomaly detected",
                    "message": f"{ex['load_kva']:.0f} kVA — {ex['reason']}",
                    "status": "acknowledged"})
    return {"alerts": out}


def _monthly(s: PeakGuardService) -> dict:
    df = s.df
    last_month = df["timestamp"].dt.tz_localize(None).dt.to_period("M").iloc[-1]
    month_df = df[df["timestamp"].dt.tz_localize(None).dt.to_period("M") == last_month]
    recorded = float(month_df["load_kva"].max())
    energy_kwh = float(month_df["energy_kwh"].sum())
    demand_charge = recorded * s.tariff["demand_charge_inr_per_kva_month"]
    energy_charge = energy_kwh * s.tariff["energy_charge_inr_per_kwh"]
    recs = s.recommendations()
    peak_rows = month_df[month_df["load_kva"] > s.threshold_kva] \
        .nlargest(10, "load_kva").sort_values("timestamp")
    events = []
    for _, r in peak_rows.iterrows():
        top = max(GROUPS, key=lambda g: r[f"{g}_kw"])
        events.append({"timestamp": fmt_ts(r["timestamp"]),
                       "load_kva": round(float(r["load_kva"]), 1),
                       "cause": f"{GROUP_NAMES[top]} largest contributor "
                                f"({r[f'{top}_kw']:.0f} kW), production "
                                f"{r['production_level_pct']:.0f}%"})
    return {
        "month": str(last_month),
        "recorded_max_demand_kva": round(recorded, 1),
        "contract_demand_kva": s.contract_kva,
        "estimated_demand_charge_inr": round(demand_charge, 0),
        "estimated_energy_charge_inr": round(energy_charge, 0),
        "estimated_total_inr": round(demand_charge + energy_charge, 0),
        "potential_saving_inr": recs["total_monthly_saving_inr"],
        "peak_events": events,
        "synthetic_data": True,
        "tariff_disclaimer": s.tariff["disclaimer"],
    }


@app.get("/api/report/monthly")
def report_monthly():
    return _monthly(svc())


@app.get("/api/report/export.csv")
def export_csv():
    s = svc()
    m = _monthly(s)
    lines = ["metric,value",
             f"month,{m['month']}",
             f"recorded_max_demand_kva,{m['recorded_max_demand_kva']}",
             f"contract_demand_kva,{m['contract_demand_kva']}",
             f"estimated_demand_charge_inr,{m['estimated_demand_charge_inr']}",
             f"estimated_energy_charge_inr,{m['estimated_energy_charge_inr']}",
             f"estimated_total_inr,{m['estimated_total_inr']}",
             f"potential_saving_inr,{m['potential_saving_inr']}",
             "synthetic_data,true",
             "", "peak_event_timestamp,load_kva,cause"]
    lines += [f"{e['timestamp']},{e['load_kva']},\"{e['cause']}\""
              for e in m["peak_events"]]
    return PlainTextResponse("\n".join(lines), media_type="text/csv",
                             headers={"Content-Disposition":
                                      "attachment; filename=peakguard-monthly-report.csv"})


@app.get("/api/report/export.html")
def export_html():
    m = _monthly(svc())
    rows = "".join(f"<tr><td>{e['timestamp']}</td><td>{e['load_kva']}</td>"
                   f"<td>{e['cause']}</td></tr>" for e in m["peak_events"])
    html = f"""<!DOCTYPE html><html><head><meta charset="utf-8">
<title>PeakGuard AI Monthly Report {m['month']}</title>
<style>body{{font-family:system-ui,sans-serif;margin:40px;color:#14213d}}
table{{border-collapse:collapse}}td,th{{border:1px solid #ccc;padding:6px 10px}}
@media print{{button{{display:none}}}}</style></head><body>
<h1>PeakGuard AI — Monthly Demand Report ({m['month']})</h1>
<p><em>Synthetic demo data. {m['tariff_disclaimer']}</em></p>
<ul>
<li>Recorded max demand: <b>{m['recorded_max_demand_kva']} kVA</b>
(contract {m['contract_demand_kva']} kVA)</li>
<li>Estimated demand charge: ₹{m['estimated_demand_charge_inr']:,.0f}</li>
<li>Estimated energy charge: ₹{m['estimated_energy_charge_inr']:,.0f}</li>
<li>Estimated total: <b>₹{m['estimated_total_inr']:,.0f}</b></li>
<li>Potential saving from load shifting: ₹{m['potential_saving_inr']:,.0f}/month</li>
</ul><h2>Peak events (&gt;90% contract demand)</h2>
<table><tr><th>Timestamp</th><th>Load kVA</th><th>Cause</th></tr>{rows}</table>
<button onclick="window.print()">Print / Save PDF</button></body></html>"""
    return HTMLResponse(html)


@app.get("/api/data/sample.csv")
def sample_csv():
    s = svc()
    sample = s.df.tail(96).copy()
    sample["timestamp"] = sample["timestamp"].dt.strftime("%Y-%m-%dT%H:%M:%S+05:30")
    return PlainTextResponse(sample.to_csv(index=False), media_type="text/csv",
                             headers={"Content-Disposition":
                                      "attachment; filename=peakguard-sample.csv"})
