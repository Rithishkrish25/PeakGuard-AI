"use client";
import Link from "next/link";
import {
  ArrowRight, Gauge, IndianRupee, Info, Siren, TrendingUp, Zap,
} from "lucide-react";
import { api, type MachineGroup } from "@/lib/api";
import { fmtDateTimeIST, fmtINR, fmtKva, fmtKw, fmtNum, fmtPct, fmtProb, fmtTimeIST, probToPct, riskTone } from "@/lib/format";
import { useApi, ErrorState, PageSkeleton, EmptyState } from "@/components/states";
import { Badge, Bar, Card, CardHeader, RiskBadge, cx } from "@/components/ui/primitives";
import { ForecastChart } from "@/components/forecast-chart";

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "amber" | "red" | "teal" }) {
  return (
    <Card className="p-4">
      <p className="text-[11px] font-semibold tracking-[0.09em] text-slate-400 uppercase">{label}</p>
      <p className={cx("mt-1.5 text-2xl font-bold tracking-tight tabular-nums",
        tone === "amber" ? "text-amber-300" : tone === "red" ? "text-red-300" : tone === "teal" ? "text-teal-300" : "text-slate-50")}>{value}</p>
      {sub ? <p className="mt-1 text-xs text-slate-400">{sub}</p> : null}
    </Card>
  );
}

function MachineBars({ groups }: { groups: MachineGroup[] }) {
  const max = Math.max(1, ...groups.map((g) => g.load_kva));
  return (
    <ul className="divide-y divide-slate-700/30">
      {groups.map((g) => {
        const pct = (g.load_kva / max) * 100;
        const tone = g.peak_contribution_pct >= 30 ? "amber" : g.peak_contribution_pct >= 18 ? "slate" : "teal";
        return (
          <li key={g.id} className="px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="text-sm font-semibold text-slate-100">{g.name} <span className="ml-1 text-xs font-normal text-slate-400">{g.status}</span></span>
              <span className="text-sm tabular-nums text-slate-200">{fmtKw(g.load_kw)} · {fmtKva(g.load_kva)} <span className="text-slate-400">({fmtPct(g.peak_contribution_pct)} of peak)</span></span>
            </div>
            <Bar pct={pct} tone={tone} className="mt-2" />
            {g.recommended_action ? <p className="mt-1.5 text-xs text-slate-400">{g.recommended_action}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

export default function CommandCentrePage() {
  const cc = useApi(() => api.commandCentre());
  const fc = useApi(() => api.forecast("24h"));

  if (cc.loading && !cc.data) return <PageSkeleton />;
  if (cc.error || !cc.data) return <ErrorState message={cc.error ?? "No data returned."} onRetry={cc.reload} />;
  const d = cc.data;
  const tone = riskTone(d.risk_level);
  const headroomTone = d.headroom_pct < 5 ? "red" : d.headroom_pct < 15 ? "amber" : "teal";
  const usedPct = d.contract_demand_kva > 0 ? (d.current_load_kva / d.contract_demand_kva) * 100 : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Command Centre</h2>
          <p className="mt-0.5 text-sm text-slate-400">Live demand position as of {fmtDateTimeIST(d.as_of)} · contract demand {fmtKva(d.contract_demand_kva)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {d.synthetic_data ? <Badge tone="amber">Synthetic demo data</Badge> : null}
          <RiskBadge level={d.risk_level} />
          <Badge tone={tone === "low" ? "teal" : tone === "critical" ? "critical" : "amber"}>Peak risk {fmtProb(d.risk_probability)}</Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi label="Current load" value={fmtKva(d.current_load_kva)} sub={`${fmtKw(d.current_load_kw)} · PF ${fmtNum(d.power_factor, 2)}`} />
        <Kpi label="Today's predicted peak" value={fmtKva(d.today_predicted_peak_kva)} sub={`Expected ${fmtTimeIST(d.today_predicted_peak_time)}`} tone={d.today_predicted_peak_kva > d.contract_demand_kva ? "red" : "amber"} />
        <Kpi label="Recorded max demand" value={fmtKva(d.recorded_max_demand_kva)} sub={`Contract ${fmtKva(d.contract_demand_kva)}`} tone={d.recorded_max_demand_kva > d.contract_demand_kva ? "red" : undefined} />
        <Kpi label="Estimated bill impact" value={fmtINR(d.estimated_bill_impact_inr)} sub="Demand-charge exposure this cycle" tone="amber" />
      </div>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Gauge className="h-4 w-4 text-teal-300" aria-hidden /> Contract-demand headroom</p>
          <p className="text-sm tabular-nums text-slate-300">
            <span className={cx("font-bold", headroomTone === "red" ? "text-red-300" : headroomTone === "amber" ? "text-amber-300" : "text-teal-300")}>{fmtKva(d.headroom_kva)}</span>
            {" "}free · {fmtPct(d.headroom_pct)} of contract · now using {fmtPct(usedPct)}
          </p>
        </div>
        <Bar pct={usedPct} tone={headroomTone} className="mt-3 h-3" />
        <div className="mt-2 flex justify-between text-[11px] text-slate-500 tabular-nums">
          <span>0 kVA</span><span>Predicted peak {fmtKva(d.today_predicted_peak_kva)}</span><span>Contract {fmtKva(d.contract_demand_kva)}</span>
        </div>
        <div className="mt-3">
          <div className="flex justify-between text-xs text-slate-400"><span>Peak-risk probability</span><span className="tabular-nums">{fmtProb(d.risk_probability)}</span></div>
          <Bar pct={probToPct(d.risk_probability)} tone={tone === "critical" ? "red" : tone === "low" ? "teal" : "amber"} className="mt-1.5" />
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="Next 24 hours — load forecast" sub="Model prediction with uncertainty band and peak-risk probability"
            action={<Link href="/forecast" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-300 hover:text-teal-200">Full forecast <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>} />
          <div className="px-2 py-2 sm:px-3">
            {fc.loading && !fc.data ? <div className="h-[300px] animate-pulse rounded-lg bg-slate-700/40" aria-busy="true" />
              : fc.error || !fc.data ? (
                <EmptyState title="Forecast unavailable" body={`${fc.error ?? ""} KPIs above are live; the chart needs /api/forecast.`} />
              ) : <ForecastChart forecast={fc.data} height={300} />}
          </div>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Urgent recommendations" sub="Highest-value load shifts right now"
            action={<Siren className="h-4 w-4 text-amber-300" aria-hidden />} />
          {d.urgent_recommendations.length === 0 ? (
            <EmptyState title="No urgent actions" body="The model sees no load shift worth making right now. Check the planner for the full list." />
          ) : (
            <ul className="divide-y divide-slate-700/30">
              {d.urgent_recommendations.map((r) => (
                <li key={r.id} className="px-4 py-3 sm:px-5">
                  <p className="text-sm font-semibold text-slate-100">{r.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{r.action}{r.delay_minutes > 0 ? ` · delay ${r.delay_minutes} min` : ""}</p>
                  <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
                    <span className="inline-flex items-center gap-1 font-semibold text-teal-300"><TrendingUp className="h-3.5 w-3.5" aria-hidden /> −{fmtKva(r.peak_reduction_kva)} peak</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-teal-300"><IndianRupee className="h-3.5 w-3.5" aria-hidden /> {fmtINR(r.monthly_saving_inr)}/month</span>
                    <span className="text-slate-400">confidence {fmtProb(r.confidence)}</span>
                  </p>
                  {r.tradeoff ? <p className="mt-1 text-xs text-amber-200/80">Trade-off: {r.tradeoff}</p> : null}
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-slate-700/40 px-4 py-3 sm:px-5">
            <Link href="/planner" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-300 hover:text-teal-200">Open load-shift planner <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Machine-group load" sub="Where the current demand is coming from"
          action={<Link href="/twin" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-300 hover:text-teal-200">Factory twin <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>} />
        {d.machine_groups.length ? <MachineBars groups={d.machine_groups} /> : <EmptyState title="No machine groups reported" body="The API returned no machine-group breakdown." />}
      </Card>

      <p className="flex items-start gap-2 rounded-xl border border-slate-700/50 bg-[#111a2a] px-4 py-3 text-xs leading-relaxed text-slate-400">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        <span>
          {d.synthetic_data ? "Demo runs on synthetic factory data — connect real meter data on the Data Upload page. " : ""}
          Tariff used: demand charge {fmtINR(d.tariff.demand_charge_inr_per_kva_month)}/kVA/month, energy {fmtINR(d.tariff.energy_charge_inr_per_kwh, { decimals: true })}/kWh,
          peak-hour {fmtINR(d.tariff.peak_hour_charge_inr_per_kwh, { decimals: true })}/kWh. {d.tariff.penalty_note} {d.tariff.disclaimer}
          {" "}Tariff values are editable in the planner — verify against your DISCOM bill before acting.
          <Zap className="sr-only" aria-hidden />
        </span>
      </p>
    </div>
  );
}
