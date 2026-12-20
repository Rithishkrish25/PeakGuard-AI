"use client";
import dynamic from "next/dynamic";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Box, LayoutGrid, MousePointerClick, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { fmtDateTimeIST, fmtKva, fmtKw, fmtPct, titleCase } from "@/lib/format";
import { useApi, ErrorState, PageSkeleton, EmptyState } from "@/components/states";
import { Badge, Bar, Button, Card, CardHeader, cx } from "@/components/ui/primitives";
import { Plan2D } from "@/components/twin/plan2d";
import { heatColor } from "@/components/twin/zones";

const TwinScene = dynamic(() => import("@/components/twin/scene"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-slate-400" aria-busy="true">
      Loading 3D factory twin…
    </div>
  ),
});

function webglSupported(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

function subscribeResize(cb: () => void): () => void {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
}

export default function TwinPage() {
  const cc = useApi(() => api.commandCentre());
  const [selected, setSelected] = useState<string | null>(null);
  const [viewChoice, setViewChoice] = useState<"3d" | "2d" | null>(null);

  // Auto-fallback: small screens and no-WebGL devices default to the 2D plan.
  const smallScreen = useSyncExternalStore(subscribeResize, () => window.innerWidth < 768, () => false);
  const webgl = useSyncExternalStore(() => () => {}, () => webglSupported(), () => true);
  const view: "3d" | "2d" = viewChoice ?? (!webgl || smallScreen ? "2d" : "3d");
  const setView = setViewChoice;
  const autoNote = viewChoice === null && !webgl
    ? "WebGL is unavailable on this device, so the 2D factory plan is shown."
    : viewChoice === null && smallScreen
      ? "2D plan shown for small screens — switch to 3D any time."
      : null;

  const groups = useMemo(() => cc.data?.machine_groups ?? [], [cc.data]);
  const topGroup = useMemo(
    () => [...groups].sort((a, b) => b.peak_contribution_pct - a.peak_contribution_pct)[0],
    [groups],
  );
  const effectiveSelected = selected ?? topGroup?.id ?? null;

  const sel = groups.find((g) => g.id === effectiveSelected) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Factory Digital Twin</h2>
          <p className="mt-0.5 max-w-2xl text-sm text-slate-400">
            Live machine-group load on the factory floor. Heat colour = share of peak demand; amber flow lines trace power
            from the transformer yard to each group. Click a group for detail.
            {cc.data ? <> As of {fmtDateTimeIST(cc.data.as_of)}.</> : ""}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-600/60 bg-[#0d1420] p-1" role="group" aria-label="Twin view">
          <Button size="sm" variant={view === "3d" ? "primary" : "ghost"} onClick={() => setView("3d")} aria-pressed={view === "3d"}>
            <Box className="h-3.5 w-3.5" aria-hidden /> 3D twin
          </Button>
          <Button size="sm" variant={view === "2d" ? "primary" : "ghost"} onClick={() => setView("2d")} aria-pressed={view === "2d"}>
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden /> 2D plan
          </Button>
        </div>
      </div>

      {cc.loading && !cc.data ? <PageSkeleton cards={2} /> : cc.error || !cc.data ? (
        <ErrorState message={cc.error ?? "No machine-group data returned."} onRetry={cc.reload} />
      ) : groups.length === 0 ? (
        <Card><EmptyState title="No machine groups reported" body="The API returned no machine-group breakdown, so the twin has nothing live to display." /></Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-4">
          <Card className="overflow-hidden xl:col-span-3">
            <div className={cx("relative w-full", view === "3d" ? "h-[68dvh] min-h-[420px]" : "p-3 sm:p-4")}>
              {view === "3d"
                ? <TwinScene groups={groups} selected={effectiveSelected} onSelect={setSelected} />
                : <Plan2D groups={groups} selected={effectiveSelected} onSelect={setSelected} />}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-700/40 px-4 py-3 text-xs text-slate-400">
              <span className="font-semibold tracking-[0.08em] text-slate-300 uppercase">Peak share</span>
              {([["<12%", 8], ["12–20%", 16], ["20–30%", 25], [">30%", 35]] as const).map(([label, pct]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: heatColor(pct), opacity: 0.75 }} /> {label}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-6 bg-amber-500" /> Load flow from transformer</span>
              {view === "3d" ? <span className="ml-auto hidden sm:inline">Drag to orbit · scroll to zoom · click a zone</span> : null}
            </div>
            {autoNote ? <p className="border-t border-slate-700/40 px-4 py-2 text-xs text-slate-500">{autoNote}</p> : null}
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader title={sel ? sel.name : "Select a machine group"} sub={sel ? `Status: ${sel.status}` : "Click a zone in the twin or plan"} />
              {sel ? (
                <div className="space-y-3 px-4 py-4 sm:px-5">
                  <div className="grid grid-cols-2 gap-3">
                    <div><p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Load</p><p className="mt-1 text-xl font-bold tabular-nums text-slate-50">{fmtKva(sel.load_kva)}</p><p className="text-xs tabular-nums text-slate-400">{fmtKw(sel.load_kw)}</p></div>
                    <div><p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Peak share</p><p className="mt-1 text-xl font-bold tabular-nums" style={{ color: heatColor(sel.peak_contribution_pct) }}>{fmtPct(sel.peak_contribution_pct)}</p></div>
                  </div>
                  <Bar pct={sel.peak_contribution_pct} tone={sel.peak_contribution_pct >= 30 ? "red" : sel.peak_contribution_pct >= 20 ? "amber" : "teal"} />
                  {sel.recommended_action ? (
                    <p className="flex items-start gap-2 rounded-lg border border-teal-500/30 bg-teal-500/10 px-3 py-2.5 text-sm leading-relaxed text-teal-100">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {sel.recommended_action}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="flex items-center gap-2 px-4 py-6 text-sm text-slate-400 sm:px-5"><MousePointerClick className="h-4 w-4" aria-hidden /> Nothing selected yet.</p>
              )}
            </Card>

            <Card>
              <CardHeader title="All machine groups" sub="Sorted by peak contribution" />
              <ul className="divide-y divide-slate-700/30">
                {[...groups].sort((a, b) => b.peak_contribution_pct - a.peak_contribution_pct).map((g) => (
                  <li key={g.id}>
                    <button onClick={() => setSelected(g.id)} aria-pressed={effectiveSelected === g.id}
                      className={cx("flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors sm:px-5",
                        effectiveSelected === g.id ? "bg-teal-500/10" : "hover:bg-slate-700/25")}>
                      <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: heatColor(g.peak_contribution_pct) }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-100">{g.name || titleCase(g.id)}</span>
                        <span className="block text-xs text-slate-400">{g.status}</span>
                      </span>
                      <span className="text-right text-sm tabular-nums text-slate-200">{fmtKva(g.load_kva)}<span className="block text-xs text-slate-400">{fmtPct(g.peak_contribution_pct)} of peak</span></span>
                    </button>
                  </li>
                ))}
              </ul>
              {cc.data.synthetic_data ? <p className="border-t border-slate-700/40 px-4 py-2.5 sm:px-5"><Badge tone="amber">Synthetic demo data</Badge></p> : null}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
