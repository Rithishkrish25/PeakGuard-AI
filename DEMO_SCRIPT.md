# PeakGuard AI — 2-Minute Demo Script

All numbers below are the actual outputs of the trained model
(`peakguard-lgbm-v1.0.0`) on the bundled synthetic dataset. Start the stack
first: `docker compose up --build` (or backend on :8000 + frontend on :3000),
then open http://localhost:3000 — or just use the live demo:
**https://peakguard-ai-ashy.vercel.app** (API:
https://peakguard-ai-api.vercel.app/health).

## 0:00–0:25 — Current load (Command Centre)

> "This is a Tamil Nadu textile mill on a 1,000 kVA contract. Right now —
> 31 December, 11:45 PM — load is only **472 kVA**, so everything looks
> safe. But December's recorded maximum demand is already **1,048 kVA**,
> above contract. One 15-minute spike set that number for the whole month.
> PeakGuard's job is to see the next spike *before* it happens."

Point at: current load card, recorded max demand, headroom bar,
"Synthetic demo data" chip (honesty: demo data, real pipeline).

## 0:25–0:55 — Peak prediction (Forecast)

> "The LightGBM model forecasts the next 24 hours and 7 days with an
> uncertainty band. Tomorrow at **2:00 PM** it predicts a peak of
> **985 kVA** — only 15 kVA below contract, with **99% peak-risk
> probability**. On held-out test data this model has MAE 13 kVA,
> sMAPE 2.2% and catches 76% of peak events, versus 46% for a
> seasonal-naive baseline."

Toggle 24 h → 7 days briefly; point at the amber peak pin, contract line,
red risk-probability trace.

## 0:55–1:20 — Reason (Peak Risk)

> "Why 2 PM? PeakGuard explains it in plain language: *'High peak risk
> between 2:00–2:30 PM because looms, air compressors, motors & drives
> loads overlap'* — looms 333 kW, compressors 175 kW, motors 155 kW at
> 98% production. In the full year of data, 329 of 469 peak intervals
> happen in the 14:00 shift-change hour. It is a scheduling problem,
> not a capacity problem."

Show the 6 risk windows across the next 7 days.

## 1:20–1:45 — Load-shift simulation (Load-Shift Planner)

> "So we shift, not shed. Delaying the loom batch start by 45 minutes
> cuts the peak by **52 kVA**. Staggering compressors saves another
> 32 kVA. Combined, the peak drops from **985 to 885 kVA**."

Move the what-if sliders live (e.g. compressors +45 min, 95% production,
36 °C → 1,012 → 965 kVA) to show the simulation re-running against the API.
Mention each recommendation shows its operational trade-off.

## 1:45–2:00 — ₹ saving + close (Planner / Alerts & Reports)

> "At the demo demand charge of ₹350 per kVA per month, that combined
> shift is worth **₹35,206 per month** — if that peak would otherwise set
> the monthly maximum. The monthly report shows December's estimated bill:
> ₹3,66,772 demand charge + ₹30,86,687 energy. PeakGuard turns a
> month-long penalty into a 45-minute scheduling decision."

Close on the Factory Twin (heat zones + click a machine group) if time
permits, and state the honest limit: synthetic demo data and editable
demo tariff — the next step is validating on a real factory's meter data
via the CSV upload page.
