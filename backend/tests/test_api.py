import io
import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health():
    r = client.get("/health"); assert r.status_code == 200
    b = r.json(); assert b["status"] == "ok" and b["synthetic_data"] is True
    assert b["data_rows"] > 30000 and b["model_version"]

def test_command_centre_shape():
    b = client.get("/api/command-centre").json()
    for k in ["as_of","current_load_kw","current_load_kva","power_factor",
              "contract_demand_kva","recorded_max_demand_kva","headroom_kva",
              "headroom_pct","today_predicted_peak_kva","today_predicted_peak_time",
              "risk_level","risk_probability","estimated_bill_impact_inr",
              "urgent_recommendations","machine_groups","tariff","synthetic_data"]:
        assert k in b, k
    assert b["risk_level"] in ("low","moderate","high","critical")
    assert [g["id"] for g in b["machine_groups"]] == \
        ["compressors","motors","looms","chillers","pumps","others"]
    assert "NOT official" in b["tariff"]["disclaimer"]

def test_forecast_shape_and_band():
    b = client.get("/api/forecast?horizon=24h").json()
    assert len(b["points"]) == 192  # 96 past actuals + 96 future
    future = [p for p in b["points"] if p["actual_kva"] is None]
    assert len(future) == 96
    for p in b["points"]:
        assert p["lower_kva"] <= p["predicted_kva"] <= p["upper_kva"]
        assert 0 <= p["peak_risk_probability"] <= 1
    assert b["summary"]["predicted_peak_kva"] > 0

def test_forecast_7d_length():
    b = client.get("/api/forecast?horizon=7d").json()
    assert len([p for p in b["points"] if p["actual_kva"] is None]) == 672

def test_what_if_changes_peak():
    body = {"machine_group":"compressors","delay_minutes":45,
            "production_level_pct":95,"temperature_c":36,
            "contract_demand_kva":1000,"demand_charge_inr_per_kva":350,
            "energy_charge_inr_per_kwh":7.5}
    b = client.post("/api/what-if", json=body).json()
    assert b["simulated_peak_kva"] < b["baseline_peak_kva"]
    assert b["peak_reduction_kva"] > 0 and b["monthly_saving_inr"] > 0
    assert len(b["points"]) == 96

def test_upload_rejects_bad():
    bad = io.BytesIO(b"foo,bar\n1,2\n")
    r = client.post("/api/data/upload", files={"file": ("bad.csv", bad, "text/csv")})
    assert r.status_code == 200
    b = r.json(); assert b["valid"] is False and b["issues"]

def test_upload_accepts_sample():
    sample = client.get("/api/data/sample.csv").content
    # sample is 96 rows = exactly one day, meets minimum
    r = client.post("/api/data/upload",
                    files={"file": ("sample.csv", io.BytesIO(sample), "text/csv")})
    b = r.json(); assert b["valid"] is True, b["issues"]
    assert b["rows"] == 96

def test_model_performance():
    b = client.get("/api/model/performance").json()
    assert len(b["models"]) >= 3 and b["selected_model"]
    assert b["feature_importance"] and b["split"]["strategy"]
    for m in b["models"]:
        assert m["mae"] > 0 and m["rmse"] >= m["mae"] * 0.9

def test_recommendations_and_reports():
    b = client.get("/api/recommendations").json()
    assert b["optimised_peak_kva"] < b["baseline_peak_kva"]
    assert b["total_monthly_saving_inr"] > 0
    m = client.get("/api/report/monthly").json()
    assert m["synthetic_data"] is True and m["estimated_total_inr"] > 0
    assert client.get("/api/report/export.csv").status_code == 200
    assert "PeakGuard" in client.get("/api/report/export.html").text
    assert client.get("/api/peak-risk").json()["threshold_kva"] == 900.0
    assert "alerts" in client.get("/api/alerts").json()
