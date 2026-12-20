"use client";
import { useState } from "react";
import { Info } from "lucide-react";
import { api, type Horizon } from "@/lib/api";
import { fmtDateTimeIST, fmtKva, fmtProb, fmtTimeIST } from "@/lib/format";
import { useApi, ErrorState, PageSkeleton } from "@/components/states";
import { Card, CardHeader, Tabs, cx } from "@/components/ui/primitives";
import { ForecastChart } from "@/components/forecast-chart";

export default function ForecastPage() {
  const [horizon, setHorizon] = useState<Horizon>("24h");
  const fc = useApi(() => api.forecast(horizon), [horizon]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Load Forecast</h2>
          <p className="mt-0.5 text-sm text-slate-400">Actual vs predicted demand (kVA) with uncertainty band, contract-demand line and peak-risk probability.</p>
        </div>
        <Tabs ariaLabel="Forecast horizon" value={horizon} onChange={setHorizon}
          options={[{ value: "24h", label: "Next 24 hours" }, { value: "7d", label: "Next 7 days" }]} />
      </div>

      {fc.loading && !fc.data ? <PageSkeleton cards={3} /> : fc.error || !fc.data ? (
        <ErrorState message={fc.error ?? "No forecast returned."} onRetry={fc.reload} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "Predicted peak", value: fmtKva(fc.data.summary.predicted_peak_kva), sub: fmtDateTimeIST(fc.data.summary.predicted_peak_time), hot: fc.data.summary.predicted_peak_kva > fc.data.summary.contract_demand_kva },
              { label: "Contract demand", value: fmtKva(fc.data.summary.contract_demand_kva), sub: "Exceeding this risks penalty / higher demand charge" },
              { label: "Peak headroom", value: fmtKva(fc.data.summary.contract_demand_kva - fc.data.summary.predicted_peak_kva), sub: fc.data.summary.predicted_peak_kva > fc.data.summary.contract_demand_kva ? "Predicted peak is ABOVE contract" : "Margin at predicted peak", hot: fc.data.summary.predicted_peak_kva > fc.data.summary.contract_demand_kva },
              { label: "Model", value: fc.data.model_version, sub: `Generated ${fmtTimeIST(fc.data.generated_at)} · ${fc.data.points.length} points` },
            ].map((k) => (
              <Card key={k.label} className="p-4">
                <p className="text-[11px] font-semibold tracking-[0.09em] text-slate-400 uppercase">{k.label}</p>
                <p className={cx("mt-1.5 truncate text-2xl font-bold tracking-tight tabular-nums", k.hot ? "text-red-300" : "text-slate-50")}>{k.value}</p>
                <p className="mt-1 text-xs text-slate-400">{k.sub}</p>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader title={horizon === "24h" ? "24-hour demand forecast" : "7-day demand forecast"}
              sub="Shaded band = prediction range · amber pins = peak markers · dotted red = peak-risk probability (right axis)" />
            <div className="px-2 py-2 sm:px-3"><ForecastChart forecast={fc.data} height={420} /></div>
          </Card>

          <Card>
            <CardHeader title="Highest-risk intervals in this horizon" sub="Points where the model flags peak risk" />
            {(() => {
              const risky = fc.data.points.filter((p) => p.is_peak_marker || (p.peak_risk_probability > 0.6));
              if (!risky.length) return <p className="px-4 py-6 text-sm text-slate-400 sm:px-5">No high-risk points flagged in this horizon.</p>;
              return (
                <ul className="grid gap-px bg-slate-700/30 sm:grid-cols-2 xl:grid-cols-3">
                  {risky.slice(0, 12).map((p) => (
                    <li key={p.timestamp} className="bg-[#16213a] px-4 py-3">
                      <p className="text-sm font-semibold text-slate-100">{fmtDateTimeIST(p.timestamp)}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-slate-400">Predicted {fmtKva(p.predicted_kva)} · range {fmtKva(p.lower_kva)}–{fmtKva(p.upper_kva)} · risk <span className="font-semibold text-amber-300">{fmtProb(p.peak_risk_probability)}</span></p>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </Card>

          <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Forecasts are model estimates, not guarantees. The band widens further into the future; use the planner to test load shifts before the predicted peak window.
          </p>
        </>
      )}
    </div>
  );
}
