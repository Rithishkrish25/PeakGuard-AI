# PeakGuard AI — EDA & Model Report

All numbers below are computed from the bundled **synthetic** dataset
(`backend/data/synthetic_factory_load.csv`, seed 42) and the trained model
artifacts (`backend/models/metrics.json`). Nothing is hardcoded in the API.

## Dataset

- 35,040 rows, 2025-01-01 00:00 → 2025-12-31 23:45 Asia/Kolkata, 15-min.
- Load kVA: mean 600, median 618, p90 819, p95 848, p99 918, max 1,189
  (anomaly spike). Contract demand 1,000 kVA.
- 469 intervals (1.3%) exceed 900 kVA (90% of contract); 107 exceed 1,000.
- 78 missing `load_kva` values injected (~0.2%); pipeline interpolates small
  gaps in time order.
- Mean machine-group kW: looms 194, compressors 106, motors 96, chillers 72,
  pumps 48, others 41.

## EDA findings

- **Time of day:** mean load rises from ~420 kVA at night to ~690–700 kVA
  through shifts A/B, dips at lunch (12:00 hour mean 644), and spikes at
  14:00 (hour mean 760) when shift-B starts overlap running loads.
  329 of 469 peak intervals (>900 kVA) occur in the 14:00 hour — the single
  biggest peak driver is the shift-change machine-start overlap, followed by
  the 13:00 post-lunch restart (60 peak intervals).
- **Shift:** A mean 671 kVA, B mean 687 kVA, C (night) mean 443 kVA.
- **Season:** monthly mean peaks in Jun–Jul (642–647 kVA) with the most
  >900 kVA intervals (Jun 94, Jul 78, May 64) as chiller load rises;
  Oct is lowest (552 kVA mean). Chiller kW vs temperature correlation 0.71;
  temperature vs total load correlation 0.42; humidity vs load −0.11.
- **Calendar:** weekday mean 653 kVA vs Sunday 370, holiday 352,
  planned-maintenance days 415.
- **Production** correlates 0.97 with load — expected, since production level
  drives the synthetic generator. In a real mill this relationship is weaker
  and production must be treated as a planned/known input at forecast time.

## Features & leakage prevention

Lags 1/4/96/672 steps (15 min/1 h/1 day/7 days), rolling mean/max (1 h, 24 h,
7 d) computed on `shift(1)` series so no feature ever sees the current row,
calendar + cyclical sin/cos, shift code, weather, production, lagged
power factor and machine-group loads, steps-since-start per group, and
machine-start flags. A unit test corrupts the current row's target and
asserts its lag/rolling features do not change. The recursive forecaster's
single-row feature builder is unit-tested to match the training feature
builder exactly (max diff 0.0).

## Validation strategy

Chronological **70/15/15 time-based split, never shuffled**:
train 2025-01-08 → 2025-09-15, validation 2025-09-15 → 2025-11-08,
test 2025-11-08 → 2025-12-31 (first week consumed by the 7-day lag/rolling
features). Metrics below are one-step-ahead on the test period.
Peak event = actual load > 900 kVA (90% of contract demand); the test period
contains 50 such intervals.

## Model comparison (test period, computed)

| Model | MAE (kVA) | RMSE (kVA) | sMAPE % | Peak recall | False-alarm rate | Peak magnitude error (kVA) |
|---|---|---|---|---|---|---|
| Seasonal-naive (lag 96) | 128.27 | 180.05 | 23.80 | 0.46 | 0.0053 | 210.96 |
| ExtraTrees (250 trees) | 14.11 | 20.90 | 2.36 | 0.66 | 0.0016 | 56.32 |
| **LightGBM (≤350 trees, early stopping)** | **13.05** | **19.70** | **2.17** | **0.76** | **0.0020** | **50.67** |

Selected: **LightGBM** (`peakguard-lgbm-v1.0.0`) — best RMSE and best peak
recall. Validation residual std = 20.28 kVA.

## Forecasting, uncertainty, peak risk

- Recursive multi-step forecast for 24 h (96 steps) and 7 d (672 steps) from
  the last dataset timestamp ("now" for the demo). Future exogenous inputs
  (weather, production, machine groups, start flags) are carried from the
  same interval one week earlier, skipping holiday/maintenance source days;
  calendar/shift are computed exactly.
- Uncertainty band (80%): prediction ± 1.28·σ·√(1 + step/96),
  σ = validation residual std — the band widens with horizon.
- Peak-risk probability per interval: logistic((predicted − 900)/σ), a
  documented calibration on threshold exceedance, not a trained classifier.
- Risk levels: critical = predicted ≥ contract demand; high = probability
  ≥ 0.55; moderate ≥ 0.25; else low.
- `estimated_bill_impact_inr` = demand charge on the predicted peak above
  the 90%-of-contract threshold, if that peak sets the monthly maximum.

## Explainability, backtest, anomalies

- Explainability method: **permutation importance** on a validation sample
  (SHAP was not installed — see dependency fallbacks below). Top features:
  production_level_pct (dominant, synthetic-data effect), steps since loom
  start, lag_1, steps since compressor/chiller start, lagged chiller load,
  temperature. Per-interval peak causes are a labelled rule+model hybrid:
  largest machine groups at the predicted peak interval plus production /
  temperature context.
- Backtest: last 30 test-period peak days — all 30 daily peaks detected
  (predicted daily peak > 900 kVA), mean absolute daily-peak error 20.9 kVA.
- Anomalies: IsolationForest (contamination 0.005) on the test period flags
  26 intervals; examples are exposed via `/api/model/performance` and
  `/api/alerts`.

## Recommendations & what-if

Delaying a machine-group start during the predicted peak window is simulated
as: reduction = group kW × deferrable share (compressors 0.38, chillers 0.32,
pumps 0.45, looms 0.22, motors 0.15, others 0.20 — demo assumptions) × delay
effectiveness (saturates ~60 min) ÷ power factor. Monthly saving =
reduction × demand charge, with the explicit caveat that it only materialises
if that peak would otherwise set the monthly recorded maximum demand.
Combined recommendations are discounted ×0.70 for overlapping windows.
What-if additionally scales the baseline curve for production level and
temperature and applies a Gaussian-shaped reduction around the peak.

## Dependency fallbacks (honest status)

Installed and used: FastAPI, Uvicorn, Pydantic, pandas, NumPy, scikit-learn,
LightGBM, **DuckDB** (dataset + features stored in
`backend/data/peakguard.duckdb`), python-multipart, httpx, pytest.
Not installed (RAM/time constraints on the build machine, optional per spec):
SHAP → permutation importance; MLflow → local JSON experiment log
(`backend/models/experiment_log.json`); polars → pandas; XGBoost → LightGBM
+ ExtraTrees comparison instead.

## Limitations

- Synthetic data only; not validated on real meter data. Real load patterns,
  production coupling and peak drivers will differ.
- Test metrics are one-step-ahead; recursive 24 h/7 d forecasts accumulate
  error, and future weather/production are carried from last week rather
  than real forecasts/schedules.
- Tariff values are editable demo assumptions in `backend/app/tariff.json`,
  **not official TANGEDCO/TNERC rates**.
- Peak-risk probability is a logistic calibration, not a trained classifier.
- Upload endpoint validates/previews CSVs only; it does not retrain on
  uploaded data. `POST /api/data/retrain` retrains in a background thread on
  the synthetic dataset.
- First forecast call per server process computes recursively (~3 s for 24 h,
  ~11 s for 7 d on the build machine) and is then cached.
