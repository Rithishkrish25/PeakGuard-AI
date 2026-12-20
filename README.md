# PeakGuard AI — Electricity Peak-Demand Forecasting & Load-Shift Advisory

**Live demo:** https://peakguard-ai-ashy.vercel.app ·
**Live API:** https://peakguard-ai-api.vercel.app/health
(FastAPI + LightGBM on Vercel Python serverless, free tier; dashboard
Next.js on Vercel with `NEXT_PUBLIC_API_URL` pointing at the API.
GitHub: https://github.com/Rithishkrish25/PeakGuard-AI)

Factories do not pay only for electricity units consumed. A short 15-minute
demand spike can raise the **demand charge for the entire month**.
PeakGuard AI predicts upcoming electricity load and peak-demand risk,
explains *why* the peak may occur, recommends which non-critical machines
should be delayed or staggered, and estimates the money that can be saved.

Built for Indian factories, textile mills, hospitals and large campuses.
The bundled demo is a **synthetic** Tamil Nadu textile factory — clearly
labelled synthetic everywhere in the UI and API. Tariff values are
**editable demo assumptions, not official TANGEDCO/TNERC rates**.

## Demo headline (from the trained model, synthetic data)

- Current load (31 Dec 2025, 11:45 PM IST): **472 kVA** (423 kW, PF 0.90)
  against a 1,000 kVA contract; December recorded max demand 1,048 kVA.
- Predicted peak: **985 kVA on 1 Jan 2026 at 2:00 PM IST**, risk **high**
  (99% probability of exceeding the 900 kVA risk threshold).
- Alert: *"High peak risk between 2:00–2:30 PM because looms, air
  compressors, motors & drives loads overlap."*
- Top recommendation: delay the loom batch start by 45 minutes →
  **−52 kVA peak, ₹18,287/month** estimated demand-charge saving.
  All recommended shifts combined: 985 → 885 kVA, **₹35,206/month**
  (only if that peak would otherwise set the monthly recorded maximum).

See [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for the 2-minute walkthrough.

## Architecture

```
backend/   FastAPI + ML pipeline (Python 3.12)
  app/data_gen.py     reproducible synthetic data generator (seed 42)
  app/ml/features.py  leakage-safe feature engineering
  app/ml/train.py     time-based split, 3-model comparison, artifacts, DuckDB
  app/service.py      recursive forecast, peak-risk, recommendations, what-if
  app/main.py         FastAPI endpoints (OpenAPI at /docs)
  app/tariff.json     editable demo tariff (NOT official rates)
  data/               synthetic CSV (35,040 rows) + DuckDB store
  models/             model.pkl, metrics.json, features.json, experiment log
  tests/              pytest: API, validation, features, model output
frontend/  Next.js 16 / React 19 / TypeScript strict / Tailwind CSS 4
  app/                8 pages: Command Centre, Forecast, Peak Risk,
                      Load-Shift Planner, Factory Twin, Model Performance,
                      Data Upload, Alerts & Reports
  components/twin/    React Three Fiber digital twin + 2D plan fallback
  lib/api.ts          typed API client (dashboard consumes live API only;
                      honest offline state if the API is down — no fake data)
docs/      DATA.md (assumptions + CSV schema), EDA_AND_MODEL_REPORT.md
scripts/   screenshots.mjs (Playwright screenshot capture)
docker-compose.yml
```

Charts use Apache ECharts; icons Lucide; subtle transitions Motion;
shadcn-pattern UI components are hand-rolled in `frontend/components/ui/`
(the shadcn CLI was not used).

## Data

12 months × 15-minute intervals = **35,040 rows** (2025, Asia/Kolkata) for a
synthetic textile mill: kW/kVA, power factor, voltage, kWh, contract and
recorded max demand, shift, production level, machine-group loads
(compressors, motors, looms, chillers, pumps, others), planned maintenance,
holiday/weekend flags, temperature/humidity/weather, and machine-start
events. Every assumption is documented in [docs/DATA.md](docs/DATA.md).
A real factory can upload its own meter CSV (documented schema, validated
server-side with a data-quality report) via the Data Upload page.

Key EDA finding: **329 of 469 peak intervals (>900 kVA) occur in the
14:00 hour** — the shift-change machine-start overlap is the single biggest
peak driver, followed by the 13:00 post-lunch restart. Summer (Jun–Jul)
chiller load raises seasonal peaks. Full analysis:
[docs/EDA_AND_MODEL_REPORT.md](docs/EDA_AND_MODEL_REPORT.md).

## Methodology

- Features: lags (15 min/1 h/1 day/7 days), rolling mean/max on `shift(1)`
  series (leakage-safe), calendar + cyclical time, shift, weather,
  production, lagged machine-group loads, time-since-machine-start.
- **Time-based split only** (chronological 70/15/15 train/validation/test);
  never random splitting. Leakage prevention is documented and unit-tested.
- Models compared: seasonal-naive baseline, ExtraTrees, LightGBM.
- 24 h and 7 d recursive forecasts with uncertainty bands
  (±1.28σ scaled by horizon, σ from validation residuals), peak-risk
  probability (logistic calibration on threshold exceedance),
  IsolationForest anomaly detection, permutation-importance explainability
  (SHAP was not installed in this environment — documented fallback),
  and backtesting on historical peak days.
- Experiment tracking: local JSON experiment log + versioned artifacts
  (`peakguard-lgbm-v1.0.0`) — MLflow was not installed; documented fallback.

### Real test metrics (held-out test: 8 Nov – 31 Dec 2025, 50 peak events)

| Model | MAE (kVA) | RMSE (kVA) | sMAPE | Peak recall | False-alarm rate | Peak magnitude error (kVA) |
|---|---|---|---|---|---|---|
| Seasonal-naive (lag 96) | 128.27 | 180.05 | 23.80% | 0.46 | 0.0053 | 210.96 |
| ExtraTrees (250 trees) | 14.11 | 20.90 | 2.36% | 0.66 | 0.0016 | 56.32 |
| **LightGBM (selected)** | **13.05** | **19.70** | **2.17%** | **0.76** | **0.0020** | **50.67** |

Backtest: last 30 test peak-days all detected; mean absolute daily-peak
error 20.9 kVA. IsolationForest flagged 26 anomalies in the test period.
All numbers are computed by the training run and served from
`backend/models/metrics.json` — nothing is hardcoded.

## Recommendation engine

Non-critical loads (loom batches, compressor starts, pump runs, chiller
restarts, motor sequencing) are simulated with deferrable-share ×
delay-effectiveness, estimating reduced peak kVA and monthly demand-charge
saving in ₹, with the operational trade-off and confidence shown per
recommendation. The Load-Shift Planner what-if simulator lets the user
change machine group, delay, production level, temperature, contract
demand and tariff values, and re-runs against the live API.

## API (FastAPI, OpenAPI at `http://localhost:8000/docs`)

`GET /health` · `GET /api/command-centre` · `GET /api/forecast?horizon=24h|7d`
· `GET /api/peak-risk` · `GET /api/recommendations` · `POST /api/what-if`
· `GET /api/model/performance` · `POST /api/data/upload` ·
`POST /api/data/retrain` · `GET /api/alerts` · `GET /api/report/monthly`
· `GET /api/report/export.csv` · `GET /api/report/export.html` (printable)
· `GET /api/data/sample.csv`

## Setup

The synthetic dataset ships in three parts
(`backend/data/synthetic_factory_load.csv.part1`–`part3`) because of
upload size limits. Join them once after cloning, or regenerate the
identical file with `python -m app.data_gen` (seed 42):

```bash
cat backend/data/synthetic_factory_load.csv.part1 \
    backend/data/synthetic_factory_load.csv.part2 \
    backend/data/synthetic_factory_load.csv.part3 \
  > backend/data/synthetic_factory_load.csv
```

### Docker (recommended)

```bash
docker compose up --build
# Dashboard: http://localhost:3000   API docs: http://localhost:8000/docs
```

### Local

Backend (Python 3.12):

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m app.data_gen        # regenerate synthetic data (seed 42)
.venv/bin/python -m app.ml.train        # train + write artifacts/metrics
.venv/bin/uvicorn app.main:app --port 8000
```

Frontend (Node 20+):

```bash
cd frontend
npm install
NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev   # or npm run build && npm start
```

### Tests

```bash
cd backend && .venv/bin/python -m pytest tests/ -q     # 13 tests
cd frontend && npm test                                # Vitest, 15 tests
cd frontend && npm run lint && npx tsc --noEmit && npm run build
cd frontend && npx playwright test                     # smoke: all 8 routes
```

## Limitations (honest)

- **Synthetic data only.** Patterns (e.g. production–load correlation 0.97)
  are generator effects; a real mill is noisier. Real meter validation is
  required before any operational or billing decision.
- Tariff values are editable demo assumptions — **not** official
  TANGEDCO/TNERC rates; verify current demand-charge and penalty rules.
- Savings apply only if the avoided peak would otherwise set the monthly
  recorded maximum demand; combined-shift savings use a sub-additive factor.
- CSV upload validates and previews data; retraining currently runs on the
  bundled dataset in a background thread (uploaded-data training is the
  next step). Peak-risk probability is calibrated exceedance, not a trained
  classifier. Future exogenous inputs are carried from the same interval
  last week. First forecast call per backend process takes a few seconds
  (7-day ≈ 5–11 s), then results are cached.
- The 3D twin is a representative industrial layout with live load/heat
  values, not a surveyed model of a specific plant; a 2D plan fallback is
  provided for mobile/low-end devices.

## Deployment notes (Vercel, free tier)

- Frontend project `peakguard-ai` → https://peakguard-ai-ashy.vercel.app
  (the plain `peakguard-ai.vercel.app` name was already taken).
  `NEXT_PUBLIC_API_URL=https://peakguard-ai-api.vercel.app` is set in
  Vercel project env (production/preview/development).
- Backend project `peakguard-ai-api` → https://peakguard-ai-api.vercel.app
  Python serverless: `backend/api/index.py` exposes the FastAPI app,
  `backend/vercel.json` rewrites all routes to it (`maxDuration: 60`).
  `backend/requirements.txt` is inference-only (fastapi, pandas, numpy,
  lightgbm, pydantic, python-multipart); full training deps are in
  `backend/requirements-train.txt`.
- Inference loads the raw LightGBM booster `backend/models/model.txt`
  (exported from `model.pkl`; predictions verified identical, max abs
  diff 0.0), so scikit-learn is not needed at runtime.
- Vercel's Python runtime lacks `libgomp.so.1`, which LightGBM needs.
  The deployed bundle ships libgomp (taken from the scikit-learn wheel,
  SONAME patched to `libgomp.so.1`) and preloads it via ctypes in
  `app/service.py`. Because the connector inline-upload has a ~128 KB
  per-call limit, the dataset CSV, model booster and libgomp were
  uploaded as gzip parts (60 KB each) and are reassembled byte-for-byte
  into `/tmp` on cold start by `api/index.py` (sha256-verified). When
  deploying from git instead, the real `data/` + `models/` files are
  present and the bootstrap is a no-op — but libgomp must still be
  provided for the serverless runtime.
- CORS allows `https://*.vercel.app` plus localhost (see `app/main.py`).
- Known serverless limit: `/api/data/retrain` cannot persist on the
  read-only serverless filesystem (and sklearn/duckdb are not in the
  inference bundle), so retraining is a local/Docker operation. All
  inference, forecast, recommendation, what-if and upload-validation
  endpoints run for real on the deployed API.
