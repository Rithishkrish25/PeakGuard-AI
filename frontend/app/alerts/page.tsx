"use client";
import { Download, FileText, Info } from "lucide-react";
import { api, downloadUrls } from "@/lib/api";
import { fmtDateTimeIST, fmtINR, fmtKva, titleCase } from "@/lib/format";
import { useApi, ErrorState, InlineError, PageSkeleton, EmptyState } from "@/components/states";
import { Badge, Card, CardHeader, TableWrap, Td, Th, cx } from "@/components/ui/primitives";

function severityTone(s: string): "critical" | "amber" | "teal" | "neutral" {
  const v = s.toLowerCase();
  if (v.includes("critical") || v.includes("high") || v.includes("severe")) return "critical";
  if (v.includes("medium") || v.includes("warning") || v.includes("moderate")) return "amber";
  if (v.includes("low") || v.includes("info") || v.includes("resolved")) return "teal";
  return "neutral";
}

export default function AlertsPage() {
  const alerts = useApi(() => api.alerts());
  const report = useApi(() => api.monthlyReport());
  const contractKva = report.data?.contract_demand_kva ?? Number.POSITIVE_INFINITY;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Alerts &amp; Reports</h2>
          <p className="mt-0.5 text-sm text-slate-400">Peak alert history and the monthly demand-charge report.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={downloadUrls.reportCsv} download className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-600/60 bg-slate-700/30 px-4 text-sm font-medium text-slate-100 hover:bg-slate-700/60">
            <Download className="h-4 w-4" aria-hidden /> Report CSV
          </a>
          <a href={downloadUrls.reportHtml} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-500 px-4 text-sm font-medium text-[#06201c] hover:bg-teal-400">
            <FileText className="h-4 w-4" aria-hidden /> Printable report (HTML)
          </a>
        </div>
      </div>

      {report.loading && !report.data ? <PageSkeleton cards={4} /> : report.error || !report.data ? (
        <InlineError message={`Monthly report unavailable: ${report.error ?? ""}`} onRetry={report.reload} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-100">Monthly report — {report.data.month}</h3>
            {report.data.synthetic_data ? <Badge tone="amber">Synthetic demo data</Badge> : null}
          </div>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              { label: "Recorded max demand", value: fmtKva(report.data.recorded_max_demand_kva), sub: `Contract ${fmtKva(report.data.contract_demand_kva)}`, hot: report.data.recorded_max_demand_kva > report.data.contract_demand_kva },
              { label: "Estimated demand charge", value: fmtINR(report.data.estimated_demand_charge_inr), sub: "Billed on recorded max demand" },
              { label: "Estimated energy charge", value: fmtINR(report.data.estimated_energy_charge_inr), sub: "kWh consumption" },
              { label: "Estimated total", value: fmtINR(report.data.estimated_total_inr), sub: `Potential saving ${fmtINR(report.data.potential_saving_inr)} with load shifting`, save: true },
            ].map((k) => (
              <Card key={k.label} className="p-4">
                <p className="text-[11px] font-semibold tracking-[0.09em] text-slate-400 uppercase">{k.label}</p>
                <p className={cx("mt-1.5 text-2xl font-bold tracking-tight tabular-nums", k.hot ? "text-red-300" : "text-slate-50")}>{k.value}</p>
                <p className={cx("mt-1 text-xs", k.save ? "font-semibold text-teal-300" : "text-slate-400")}>{k.sub}</p>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader title="Peak events this month" sub="The intervals that set (or threatened) the recorded maximum demand" />
            {report.data.peak_events.length === 0 ? (
              <EmptyState title="No peak events recorded" body="No demand peaks were recorded for this month." />
            ) : (
              <TableWrap>
                <thead><tr><Th>When (IST)</Th><Th right>Load</Th><Th>Likely cause</Th></tr></thead>
                <tbody>
                  {report.data.peak_events.map((e, i) => (
                    <tr key={`${e.timestamp}-${i}`} className="hover:bg-slate-700/20">
                      <Td>{fmtDateTimeIST(e.timestamp)}</Td>
                      <Td right><span className={e.load_kva > contractKva ? "font-semibold text-red-300" : undefined}>{fmtKva(e.load_kva)}</span></Td>
                      <Td>{e.cause || "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
            <p className="flex items-start gap-2 border-t border-slate-700/40 px-4 py-3 text-xs leading-relaxed text-slate-500 sm:px-5">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {report.data.tariff_disclaimer}
            </p>
          </Card>
        </>
      )}

      <Card>
        <CardHeader title="Alert history" sub="Peak-risk and demand alerts issued by the system" />
        {alerts.loading && !alerts.data ? (
          <div className="space-y-2 px-4 py-4 sm:px-5" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-700/40" />)}
          </div>
        ) : alerts.error || !alerts.data ? (
          <div className="px-4 py-4 sm:px-5"><InlineError message={alerts.error ?? "Alerts unavailable."} onRetry={alerts.reload} /></div>
        ) : alerts.data.alerts.length === 0 ? (
          <EmptyState title="No alerts yet" body="When predicted demand threatens the contract limit, alerts will appear here with severity and status." />
        ) : (
          <ul className="divide-y divide-slate-700/30">
            {alerts.data.alerts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start gap-3 px-4 py-3 sm:px-5">
                <Badge tone={severityTone(a.severity)} className="mt-0.5">{titleCase(a.severity)}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-100">{a.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{a.message}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs tabular-nums text-slate-400">{fmtDateTimeIST(a.timestamp)}</p>
                  <Badge tone={a.status.toLowerCase().includes("resolv") || a.status.toLowerCase().includes("closed") ? "teal" : "neutral"} className="mt-1">{titleCase(a.status)}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {alerts.error && report.error ? <ErrorState message={alerts.error} onRetry={() => { alerts.reload(); report.reload(); }} /> : null}
    </div>
  );
}
