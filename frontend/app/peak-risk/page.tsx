"use client";
import Link from "next/link";
import { ArrowRight, BellRing, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { fmtDateTimeIST, fmtKva, fmtProb, probToPct, titleCase } from "@/lib/format";
import { useApi, ErrorState, PageSkeleton, EmptyState } from "@/components/states";
import { Badge, Bar, Card, CardHeader, TableWrap, Td, Th } from "@/components/ui/primitives";

export default function PeakRiskPage() {
  const risk = useApi(() => api.peakRisk());
  const thresholdKva = risk.data?.threshold_kva;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Peak Risk Windows</h2>
        <p className="mt-0.5 text-sm text-slate-400">
          Upcoming intervals where predicted demand threatens the threshold
          {risk.data ? <> of <span className="font-semibold text-amber-300">{fmtKva(risk.data.threshold_kva)}</span></> : ""}.
          Act before the window starts — shifting load after the peak is recorded does not reduce the demand charge.
        </p>
      </div>

      {risk.loading && !risk.data ? <PageSkeleton cards={3} /> : risk.error || !risk.data ? (
        <ErrorState message={risk.error ?? "No peak-risk data returned."} onRetry={risk.reload} />
      ) : risk.data.intervals.length === 0 ? (
        <Card><EmptyState title="No high-risk windows ahead" body="The model does not expect demand to threaten the threshold in the forecast horizon. Keep monitoring from the command centre." /></Card>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            {risk.data.intervals.map((iv, i) => {
              const pct = probToPct(iv.risk_probability);
              const tone = pct >= 75 ? "red" : pct >= 50 ? "amber" : "slate";
              return (
                <Card key={`${iv.start}-${i}`} className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-50">{fmtDateTimeIST(iv.start)} → {fmtDateTimeIST(iv.end)}</p>
                      <p className="mt-0.5 text-xs text-slate-400">Predicted peak <span className="font-semibold text-amber-300">{fmtKva(iv.predicted_peak_kva)}</span> vs threshold {fmtKva(thresholdKva)}</p>
                    </div>
                    <Badge tone={pct >= 75 ? "critical" : pct >= 50 ? "amber" : "neutral"}>{fmtProb(iv.risk_probability)} risk</Badge>
                  </div>
                  <Bar pct={pct} tone={tone} className="mt-3" />
                  {iv.alert_text ? (
                    <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
                      <BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {iv.alert_text}
                    </p>
                  ) : null}
                  {iv.causes.length ? (
                    <div className="mt-3">
                      <p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Likely causes</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-300">
                        {iv.causes.map((c) => <li key={c}>{c}</li>)}
                      </ul>
                    </div>
                  ) : null}
                  {iv.machine_groups.length ? (
                    <p className="mt-3 flex flex-wrap gap-1.5">
                      {iv.machine_groups.map((g) => <Badge key={g} tone="neutral">{titleCase(g)}</Badge>)}
                    </p>
                  ) : null}
                  {iv.recommended_action ? (
                    <p className="mt-3 flex items-start gap-2 text-sm text-teal-200">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {iv.recommended_action}
                    </p>
                  ) : null}
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader title="All risk windows" sub="Summary table"
              action={<Link href="/planner" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-300 hover:text-teal-200">Plan a load shift <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>} />
            <TableWrap>
              <thead><tr><Th>Window (IST)</Th><Th right>Predicted peak</Th><Th right>Risk</Th><Th>Groups involved</Th><Th>Recommended action</Th></tr></thead>
              <tbody>
                {risk.data.intervals.map((iv, i) => (
                  <tr key={`${iv.start}-row-${i}`} className="hover:bg-slate-700/20">
                    <Td>{fmtDateTimeIST(iv.start)} → {fmtDateTimeIST(iv.end)}</Td>
                    <Td right>{fmtKva(iv.predicted_peak_kva)}</Td>
                    <Td right>{fmtProb(iv.risk_probability)}</Td>
                    <Td>{iv.machine_groups.map(titleCase).join(", ") || "—"}</Td>
                    <Td>{iv.recommended_action || "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </Card>
        </>
      )}
    </div>
  );
}
