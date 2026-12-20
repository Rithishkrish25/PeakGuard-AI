"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EChartsOption } from "echarts";
import { IndianRupee, Play, TrendingDown } from "lucide-react";
import { api, buildWhatIfPayload, MACHINE_GROUP_IDS, type WhatIfFormState, type WhatIfResult } from "@/lib/api";
import { fmtAxisTime, fmtINR, fmtKva, fmtProb, titleCase } from "@/lib/format";
import { useApi, ErrorState, InlineError, PageSkeleton, EmptyState } from "@/components/states";
import { Badge, Button, Card, CardHeader, Input, Label, RiskBadge, Select, Slider, TableWrap, Td, Th } from "@/components/ui/primitives";
import { EChart, baseOption, CHART_COLORS } from "@/components/chart";

const DEFAULT_FORM: WhatIfFormState = {
  machineGroup: "compressors", delayMinutes: 30, productionLevelPct: 100, temperatureC: 34,
  contractDemandKva: 1000, demandCharge: 350, energyCharge: 7.5,
};

function whatIfOption(result: WhatIfResult): EChartsOption {
  return {
    ...baseOption(),
    legend: { top: 0, right: 0, textStyle: { color: "#a8b8d0", fontSize: 11 }, icon: "roundRect", itemWidth: 14, itemHeight: 4, data: ["Baseline", "Simulated"] },
    xAxis: { type: "category", boundaryGap: false, data: result.points.map((p) => fmtAxisTime(p.timestamp)),
      axisLine: { lineStyle: { color: "rgba(100,116,139,0.4)" } },
      axisLabel: { color: CHART_COLORS.axis, fontSize: 10, hideOverlap: true }, axisTick: { show: false } },
    yAxis: { type: "value", scale: true, name: "kVA", nameTextStyle: { color: CHART_COLORS.axis, fontSize: 10 },
      splitLine: { lineStyle: { color: CHART_COLORS.grid } }, axisLabel: { color: CHART_COLORS.axis, fontSize: 10 } },
    series: [
      { name: "Baseline", type: "line", symbol: "none", smooth: 0.25,
        lineStyle: { color: CHART_COLORS.amber, width: 2, type: "dashed" }, itemStyle: { color: CHART_COLORS.amber },
        areaStyle: { color: "rgba(245,158,11,0.08)" }, data: result.points.map((p) => p.baseline_kva) },
      { name: "Simulated", type: "line", symbol: "none", smooth: 0.25,
        lineStyle: { color: CHART_COLORS.teal, width: 2.5 }, itemStyle: { color: CHART_COLORS.teal },
        areaStyle: { color: "rgba(45,212,191,0.10)" }, data: result.points.map((p) => p.simulated_kva) },
    ],
  };
}

export default function PlannerPage() {
  const recs = useApi(() => api.recommendations());
  const cc = useApi(() => api.commandCentre());
  const [edits, setEdits] = useState<Partial<WhatIfFormState>>({});
  const [result, setResult] = useState<WhatIfResult | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const runSeq = useRef(0);

  // Tariff/contract inputs seed from the live command-centre payload;
  // user edits override the seed.
  const form: WhatIfFormState = useMemo(() => ({
    ...DEFAULT_FORM,
    ...(cc.data ? {
      contractDemandKva: cc.data.contract_demand_kva || DEFAULT_FORM.contractDemandKva,
      demandCharge: cc.data.tariff.demand_charge_inr_per_kva_month || DEFAULT_FORM.demandCharge,
      energyCharge: cc.data.tariff.energy_charge_inr_per_kwh || DEFAULT_FORM.energyCharge,
    } : {}),
    ...edits,
  }), [cc.data, edits]);

  const run = useCallback(async (f: WhatIfFormState) => {
    const seq = ++runSeq.current;
    setRunning(true);
    setSimError(null);
    try {
      const r = await api.whatIf(buildWhatIfPayload(f));
      if (runSeq.current === seq) setResult(r);
    } catch (e) {
      if (runSeq.current === seq) setSimError(e instanceof Error ? e.message : "Simulation failed.");
    } finally {
      if (runSeq.current === seq) setRunning(false);
    }
  }, []);

  // Debounced auto-run whenever the form changes (after initial seed settles).
  useEffect(() => {
    const t = setTimeout(() => void run(form), 450);
    return () => clearTimeout(t);
  }, [form, run]);

  const set = <K extends keyof WhatIfFormState>(key: K, value: WhatIfFormState[K]) =>
    setEdits((e) => ({ ...e, [key]: value }));

  const option = useMemo(() => (result ? whatIfOption(result) : null), [result]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Load-Shift Planner</h2>
        <p className="mt-0.5 text-sm text-slate-400">Model-recommended shifts, plus a what-if simulator. Change any control — the simulation re-runs automatically against the live API.</p>
      </div>

      {recs.loading && !recs.data ? <PageSkeleton cards={3} /> : recs.error || !recs.data ? (
        <ErrorState message={recs.error ?? "No recommendations returned."} onRetry={recs.reload} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Card className="p-4">
              <p className="text-[11px] font-semibold tracking-[0.09em] text-slate-400 uppercase">Baseline peak</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-300">{fmtKva(recs.data.baseline_peak_kva)}</p>
              <p className="mt-1 text-xs text-slate-400">If nothing changes</p>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] font-semibold tracking-[0.09em] text-slate-400 uppercase">Optimised peak</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-teal-300">{fmtKva(recs.data.optimised_peak_kva)}</p>
              <p className="mt-1 text-xs text-slate-400">After all recommended shifts</p>
            </Card>
            <Card className="col-span-2 p-4 lg:col-span-1">
              <p className="text-[11px] font-semibold tracking-[0.09em] text-slate-400 uppercase">Total monthly saving</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-teal-300">{fmtINR(recs.data.total_monthly_saving_inr)}</p>
              <p className="mt-1 text-xs text-slate-400">Estimated demand-charge saving</p>
            </Card>
          </div>

          <Card>
            <CardHeader title="Recommended load shifts" sub="Ranked by the model — peak reduction, saving, trade-off and confidence" />
            {recs.data.recommendations.length === 0 ? (
              <EmptyState title="No shifts recommended" body="The model sees no worthwhile load shift for the upcoming peak window." />
            ) : (
              <TableWrap>
                <thead><tr><Th>Recommendation</Th><Th>Group</Th><Th right>Delay</Th><Th right>Peak reduction</Th><Th right>Saving / month</Th><Th>Trade-off</Th><Th right>Confidence</Th></tr></thead>
                <tbody>
                  {recs.data.recommendations.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-700/20">
                      <Td><span className="font-semibold text-slate-100">{r.title}</span><span className="block text-xs text-slate-400">{r.action}</span></Td>
                      <Td><Badge tone="neutral">{titleCase(r.machine_group)}</Badge></Td>
                      <Td right>{r.delay_minutes} min</Td>
                      <Td right><span className="font-semibold text-teal-300">−{fmtKva(r.peak_reduction_kva)}</span></Td>
                      <Td right><span className="font-semibold text-teal-300">{fmtINR(r.monthly_saving_inr)}</span></Td>
                      <Td className="max-w-[260px] text-xs text-amber-200/85">{r.tradeoff || "—"}</Td>
                      <Td right>{fmtProb(r.confidence)}</Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </>
      )}

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader title="What-if simulator" sub="Delay a machine group and see the peak + bill effect" />
          <form className="space-y-4 px-4 py-4 sm:px-5" onSubmit={(e) => { e.preventDefault(); void run(form); }}>
            <div>
              <Label htmlFor="wi-group">Machine group</Label>
              <Select id="wi-group" value={form.machineGroup} onChange={(e) => set("machineGroup", e.target.value)} className="mt-1.5">
                {MACHINE_GROUP_IDS.map((id) => <option key={id} value={id}>{titleCase(id)}</option>)}
              </Select>
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <Label htmlFor="wi-delay">Start delay</Label>
                <span className="text-sm font-semibold tabular-nums text-teal-300">{form.delayMinutes} min</span>
              </div>
              <Slider id="wi-delay" min={0} max={180} step={5} value={form.delayMinutes}
                onChange={(e) => set("delayMinutes", Number(e.target.value))} className="mt-2" />
              <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>Now</span><span>3 hours</span></div>
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <Label htmlFor="wi-prod">Production level</Label>
                <span className="text-sm font-semibold tabular-nums text-teal-300">{form.productionLevelPct}%</span>
              </div>
              <Slider id="wi-prod" min={40} max={130} step={5} value={form.productionLevelPct}
                onChange={(e) => set("productionLevelPct", Number(e.target.value))} className="mt-2" />
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <Label htmlFor="wi-temp">Ambient temperature</Label>
                <span className="text-sm font-semibold tabular-nums text-teal-300">{form.temperatureC}°C</span>
              </div>
              <Slider id="wi-temp" min={15} max={48} step={1} value={form.temperatureC}
                onChange={(e) => set("temperatureC", Number(e.target.value))} className="mt-2" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="wi-contract">Contract demand (kVA)</Label>
                <Input id="wi-contract" type="number" min={50} step={10} value={form.contractDemandKva}
                  onChange={(e) => set("contractDemandKva", Number(e.target.value))} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="wi-demand">Demand charge (₹/kVA/mo)</Label>
                <Input id="wi-demand" type="number" min={0} step={5} value={form.demandCharge}
                  onChange={(e) => set("demandCharge", Number(e.target.value))} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="wi-energy">Energy charge (₹/kWh)</Label>
                <Input id="wi-energy" type="number" min={0} step={0.1} value={form.energyCharge}
                  onChange={(e) => set("energyCharge", Number(e.target.value))} className="mt-1.5" />
              </div>
            </div>
            <p className="text-xs text-slate-500">Tariff fields are seeded from the API and editable — match them to your DISCOM bill for realistic savings.</p>
            <Button type="submit" disabled={running} className="w-full sm:w-auto">
              <Play className="h-4 w-4" aria-hidden /> {running ? "Simulating…" : "Run simulation"}
            </Button>
          </form>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader title="Simulation result" sub="Baseline (dashed amber) vs simulated (teal) demand"
            action={result ? <RiskBadge level={result.risk_level} /> : undefined} />
          <div className="px-4 py-4 sm:px-5">
            {simError ? <InlineError message={simError} onRetry={() => void run(form)} /> : null}
            {!result && !simError ? (
              <div className="flex h-[300px] items-center justify-center text-sm text-slate-400" aria-busy={running}>
                {running ? "Running simulation against the API…" : "Adjust a control to run the simulation."}
              </div>
            ) : result ? (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div><p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Baseline peak</p><p className="mt-1 text-xl font-bold tabular-nums text-amber-300">{fmtKva(result.baseline_peak_kva)}</p></div>
                  <div><p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Simulated peak</p><p className="mt-1 text-xl font-bold tabular-nums text-teal-300">{fmtKva(result.simulated_peak_kva)}</p></div>
                  <div><p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Peak reduction</p><p className="mt-1 flex items-center gap-1 text-xl font-bold tabular-nums text-teal-300"><TrendingDown className="h-4 w-4" aria-hidden />{fmtKva(result.peak_reduction_kva)}</p></div>
                  <div><p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Monthly saving</p><p className="mt-1 flex items-center gap-1 text-xl font-bold tabular-nums text-teal-300"><IndianRupee className="h-4 w-4" aria-hidden />{fmtINR(result.monthly_saving_inr).replace("₹", "")}</p></div>
                </div>
                {option ? <div className="mt-2"><EChart option={option} height={300} ariaLabel={`What-if chart: peak falls from ${fmtKva(result.baseline_peak_kva)} to ${fmtKva(result.simulated_peak_kva)}`} /></div> : null}
                {result.explanation ? <p className="mt-3 rounded-lg border border-slate-700/50 bg-[#111a2a] px-3 py-2.5 text-sm leading-relaxed text-slate-300">{result.explanation}</p> : null}
                {running ? <p className="mt-2 text-xs text-slate-500" aria-live="polite">Updating simulation…</p> : null}
              </>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
