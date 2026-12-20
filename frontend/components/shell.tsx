"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  Activity, BellRing, Boxes, CalendarClock, Database, Factory, Gauge,
  LineChart, TriangleAlert, Zap,
} from "lucide-react";
import { api, type Health } from "@/lib/api";
import { cx } from "@/components/ui/primitives";

const NAV = [
  { href: "/", label: "Command Centre", icon: Gauge },
  { href: "/forecast", label: "Forecast", icon: LineChart },
  { href: "/peak-risk", label: "Peak Risk", icon: TriangleAlert },
  { href: "/planner", label: "Load-Shift Planner", icon: CalendarClock },
  { href: "/twin", label: "Factory Twin", icon: Factory },
  { href: "/model", label: "Model Performance", icon: Activity },
  { href: "/data", label: "Data Upload", icon: Database },
  { href: "/alerts", label: "Alerts & Reports", icon: BellRing },
] as const;

function useHealth(): { health: Health | null; online: boolean | null } {
  const [health, setHealth] = useState<Health | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const h = await api.health();
        if (alive) { setHealth(h); setOnline(true); }
      } catch { if (alive) setOnline(false); }
    };
    void check();
    const t = setInterval(() => void check(), 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return { health, online };
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { health, online } = useHealth();
  const current = NAV.find((n) => n.href === pathname) ?? NAV[0];

  return (
    <div className="app-bg min-h-dvh">
      {/* Sidebar (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-700/50 bg-[#111a2a]/95 lg:flex">
        <Link href="/" className="flex items-center gap-3 px-5 py-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/40">
            <Zap className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <span className="block text-[15px] font-bold tracking-tight text-white">PeakGuard AI</span>
            <span className="block text-[11px] tracking-wide text-slate-400">Peak-demand intelligence</span>
          </span>
        </Link>
        <nav aria-label="Primary" className="flex-1 space-y-1 px-3">
          {NAV.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
                className={cx("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active ? "bg-teal-500/12 text-teal-200 ring-1 ring-inset ring-teal-500/30" : "text-slate-300 hover:bg-slate-700/30 hover:text-white")}>
                <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden /> {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-700/50 px-5 py-4 text-xs text-slate-400">
          <p className="flex items-center gap-2">
            <span aria-hidden className={cx("h-2 w-2 rounded-full", online === null ? "bg-slate-500" : online ? "bg-teal-400" : "bg-red-400")} />
            {online === null ? "Checking API…" : online ? `API online · model ${health?.model_version ?? "—"}` : "API offline"}
          </p>
          {health ? <p className="mt-1.5 flex items-center gap-1.5"><Boxes className="h-3.5 w-3.5" aria-hidden /> {health.data_rows.toLocaleString("en-IN")} data rows{health.synthetic_data ? " · synthetic demo data" : ""}</p> : null}
        </div>
      </aside>

      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-slate-700/50 bg-[#0d1420]/90 backdrop-blur lg:ml-60">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 lg:hidden">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/40"><Zap className="h-4 w-4" aria-hidden /></span>
            <span className="text-sm font-bold text-white">PeakGuard AI</span>
          </Link>
          <h1 className="hidden text-sm font-semibold tracking-tight text-slate-100 lg:block">{current.label}</h1>
          <span className="ml-auto flex items-center gap-2 text-xs text-slate-400">
            <span aria-hidden className={cx("h-2 w-2 rounded-full", online === null ? "bg-slate-500" : online ? "bg-teal-400" : "bg-red-400")} />
            {online === null ? "Checking…" : online ? "Live API" : "API offline"}
            {health?.synthetic_data ? <span className="hidden rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-300 ring-1 ring-amber-500/40 sm:inline">Synthetic demo data</span> : null}
          </span>
        </div>
      </header>

      <main className="lg:ml-60">
        <motion.div key={pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }}
          className="mx-auto max-w-[1440px] px-4 py-5 pb-24 sm:px-6 lg:pb-8">
          {children}
        </motion.div>
      </main>

      {/* Bottom nav (mobile) */}
      <nav aria-label="Primary mobile" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-700/60 bg-[#111a2a]/97 backdrop-blur lg:hidden">
        <ul className="grid grid-cols-4">
          {NAV.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={active ? "page" : undefined}
                  className={cx("flex flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-medium",
                    active ? "text-teal-300" : "text-slate-400")}>
                  <Icon className="h-5 w-5" aria-hidden />
                  <span className="max-w-full truncate">{item.label.replace("Load-Shift ", "").replace(" Performance", "").replace(" & Reports", "")}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
