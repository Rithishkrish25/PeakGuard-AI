"use client";
import { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { CheckCircle2, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { fmtDateIST, fmtDateTimeIST, fmtKva, fmtNum, fmtProb, titleCase } from "@/lib/format";
import { useApi, ErrorState, PageSkeleton, EmptyState } from "@/components/states";
import { Badge, Card, CardHeader, TableWrap, Td, Th, cx } from "@/components/ui/primitives";
import { EChart, CHART_COLORS } from "@/components/chart";

const DEFINITIONS: [string, string][] = [
  ["MAE", "Mean absolute error (kVA) — average size of the forecast miss. Lower is better."],
  ["RMSE", "Root-mean-square error (kVA) — penalises large misses more than MAE. Lower is better."],
  ["sMAPE", "Symmetric mean absolute percentage error — scale-free accuracy. Lower is better."],
  ["Peak recall", "Share of real peak events the model flagged in advance. Higher is better — missing a peak costs money."],
  ["False-alarm rate", "Share of peak alerts where no peak materialised. Lower is better — too many false alarms and operators stop listening."],
  ["Peak magnitude error", "Average error in the predicted size of the peak itself (kVA). Lower is better."],
];

export default function ModelPage() {
  const mp = useApi(() => api.modelPerformance());
  const selectedModel = mp.data?.selected_model;

  const importanceOption = useMemo<EChartsOption | null>(() => {
    if (!mp.data) return null;
    const rows = [...mp.data.feature_importance].sort((a, b) => a.importance - b.importance).slice(-14);
    return {
      backgroundColor: "transparent",
      textStyle: { fontFamily: "Inter, system-ui, sans-serif", color: "#cbd5e1" },
      grid: { left: 8, right: 40, top: 8, bottom: 4, containLabel: true },
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, backgroundColor: "#0d1420", borderColor: "rgba(100,116,139,0.5)", textStyle: { color: "#e2e8f0", fontSize: 12 } },
      xAxis: { type: "value", splitLine: { lineStyle: { color: CHART_COLORS.grid } }, axisLabel: { color: CHART_COLORS.axis, fontSize: 10 } },
      yAxis: { type: "category", data: rows.map((r) => titleCase(r.feature)), axisLabel: { color: "#a8b8d0", fontSize: 11 }, axisTick: { show: false }, axisLine: { show: false } },
      series: [{ type: "bar", data: rows.map((r) => r.importance), barMaxWidth: 16,
        itemStyle: { color: CHART_COLORS.teal, borderRadius: [0, 4, 4, 0] },
        label: { show: true, position: "right", color: "#a8b8d0", fontSize: 10, formatter: (p: { value?: unknown }) => fmtNum(Number(p.value ?? 0), 3) } }],
      animationDuration: 500,
    };
  }, [mp.data]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Model Performance</h2>
        <p className="mt-0.5 text-sm text-slate-400">
          How the forecasting model was evaluated — held-out test data, peak detection quality, and honest limitations.
          {mp.data ? <> Model <span className="font-semibold text-slate-200">{mp.data.model_version}</span>, trained {fmtDateTimeIST(mp.data.trained_at)}.</> : ""}
        </p>
      </div>

      {mp.loading && !mp.data ? <PageSkeleton cards={3} /> : mp.error || !mp.data ? (
        <ErrorState message={mp.error ?? "No model performance data returned."} onRetry={mp.reload} />
      ) : (
        <>
          <Card>
            <CardHeader title="Model comparison" sub={`Selected model: ${mp.data.selected_model} · explainability: ${mp.data.explainability_method}`} />
            <TableWrap>
              <thead><tr><Th>Model</Th><Th right>MAE (kVA)</Th><Th right>RMSE (kVA)</Th><Th right>sMAPE</Th><Th right>Peak recall</Th><Th right>False alarms</Th><Th right>Peak magnitude error</Th></tr></thead>
              <tbody>
                {mp.data.models.map((m) => {
                  const selected = m.name === selectedModel;
                  return (
                    <tr key={m.name} className={cx(selected ? "bg-teal-500/10" : "hover:bg-slate-700/20")}>
                      <Td><span className="font-semibold text-slate-100">{m.name}</span>{selected ? <Badge tone="teal" className="ml-2">Selected</Badge> : null}</Td>
                      <Td right>{fmtNum(m.mae, 1)}</Td>
                      <Td right>{fmtNum(m.rmse, 1)}</Td>
                      <Td right>{fmtNum(m.smape, 2)}%</Td>
                      <Td right>{fmtProb(m.peak_recall)}</Td>
                      <Td right>{fmtProb(m.false_alarm_rate)}</Td>
                      <Td right>{fmtKva(m.peak_magnitude_error_kva, 1)}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
            <div className="grid gap-x-6 gap-y-2 border-t border-slate-700/40 px-4 py-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-3">
              {DEFINITIONS.map(([term, def]) => (
                <p key={term} className="text-xs leading-relaxed text-slate-400"><span className="font-semibold text-slate-200">{term}:</span> {def}</p>
              ))}
            </div>
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Feature importance" sub={`What drives the forecast (${mp.data.explainability_method})`} />
              <div className="px-2 py-2 sm:px-3">
                {importanceOption && mp.data.feature_importance.length
                  ? <EChart option={importanceOption} height={340} ariaLabel="Feature importance bar chart" />
                  : <EmptyState title="No feature importance reported" body="The API returned no feature-importance values." />}
              </div>
            </Card>

            <Card>
              <CardHeader title="Train / validation / test split" sub="Time-ordered evaluation — no future data leaks into training" />
              <dl className="divide-y divide-slate-700/30 text-sm">
                {([
                  ["Training", mp.data.split.train_start, mp.data.split.train_end],
                  ["Validation", mp.data.split.validation_start, mp.data.split.validation_end],
                  ["Test (held out)", mp.data.split.test_start, mp.data.split.test_end],
                ] as const).map(([label, a, b]) => (
                  <div key={label} className="flex flex-wrap justify-between gap-2 px-4 py-3 sm:px-5">
                    <dt className="font-semibold text-slate-200">{label}</dt>
                    <dd className="tabular-nums text-slate-400">{fmtDateIST(a)} → {fmtDateIST(b)}</dd>
                  </div>
                ))}
              </dl>
              <p className="border-t border-slate-700/40 px-4 py-3 text-xs leading-relaxed text-slate-400 sm:px-5">{mp.data.split.strategy}</p>

              <div className="border-t border-slate-700/40 px-4 py-4 sm:px-5">
                <h3 className="text-sm font-semibold text-slate-100">Anomaly detection</h3>
                <p className="mt-1 text-xs text-slate-400">Method: {mp.data.anomaly_summary.method} · <span className="font-semibold text-amber-300">{mp.data.anomaly_summary.count} anomalies</span> found in the data.</p>
                {mp.data.anomaly_summary.examples.length ? (
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                    {mp.data.anomaly_summary.examples.slice(0, 6).map((ex, i) => (
                      <li key={`${ex.timestamp}-${i}`} className="flex flex-wrap gap-x-2">
                        <span className="tabular-nums text-slate-400">{fmtDateTimeIST(ex.timestamp)}</span>
                        <span className="font-semibold tabular-nums">{fmtKva(ex.load_kva)}</span>
                        <span className="text-slate-400">{ex.reason}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader title="Backtest — predicted vs actual daily peak" sub="Held-out days: did the model see the peak coming?" />
            {mp.data.backtest.length === 0 ? <EmptyState title="No backtest rows" body="The API returned no backtest results." /> : (
              <TableWrap>
                <thead><tr><Th>Date</Th><Th right>Actual peak</Th><Th right>Predicted peak</Th><Th right>Error</Th><Th>Peak detected</Th></tr></thead>
                <tbody>
                  {mp.data.backtest.map((b) => (
                    <tr key={b.date} className="hover:bg-slate-700/20">
                      <Td>{fmtDateIST(b.date)}</Td>
                      <Td right>{fmtKva(b.actual_peak_kva)}</Td>
                      <Td right>{fmtKva(b.predicted_peak_kva)}</Td>
                      <Td right><span className={Math.abs(b.error_kva) > 60 ? "text-amber-300" : undefined}>{b.error_kva > 0 ? "+" : ""}{fmtKva(b.error_kva)}</span></Td>
                      <Td>{b.detected
                        ? <span className="inline-flex items-center gap-1 font-semibold text-teal-300"><CheckCircle2 className="h-4 w-4" aria-hidden /> Yes</span>
                        : <span className="inline-flex items-center gap-1 font-semibold text-red-300"><XCircle className="h-4 w-4" aria-hidden /> Missed</span>}</Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-slate-100">Limitations — read before acting on a forecast</h3>
            {mp.data.limitations.length ? (
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-300">
                {mp.data.limitations.map((l) => <li key={l}>{l}</li>)}
              </ul>
            ) : <p className="mt-2 text-sm text-slate-400">No limitations reported by the API.</p>}
          </Card>
        </>
      )}
    </div>
  );
}
