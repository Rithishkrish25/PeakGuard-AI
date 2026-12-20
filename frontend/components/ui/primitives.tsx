"use client";
/** shadcn-style primitives, hand-rolled (no shadcn CLI): button, card, badge,
 *  slider, select, table, tabs patterns with the same composition API spirit. */
import * as React from "react";
import { riskTone, type RiskTone } from "@/lib/format";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* Button */
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
};
export function Button({ variant = "primary", size = "md", className, ...props }: ButtonProps) {
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-400 disabled:pointer-events-none disabled:opacity-50",
        size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm",
        variant === "primary" && "bg-teal-500 text-[#06201c] hover:bg-teal-400",
        variant === "secondary" && "border border-slate-600/60 bg-slate-700/30 text-slate-100 hover:bg-slate-700/60",
        variant === "ghost" && "text-slate-300 hover:bg-slate-700/40 hover:text-white",
        variant === "danger" && "bg-red-500/90 text-white hover:bg-red-400",
        className,
      )}
      {...props}
    />
  );
}

/* Card */
export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <section className={cx("rounded-xl border border-slate-700/50 bg-[#16213a]/80 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_10px_30px_rgba(0,0,0,0.25)]", className)}>{children}</section>;
}
export function CardHeader({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-700/40 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-tight text-slate-50">{title}</h2>
        {sub ? <p className="mt-0.5 text-xs text-slate-400">{sub}</p> : null}
      </div>
      {action}
    </header>
  );
}

/* Badge */
const toneCls: Record<RiskTone | "neutral" | "teal" | "amber", string> = {
  critical: "bg-red-500/15 text-red-300 ring-red-500/40",
  high: "bg-amber-500/15 text-amber-300 ring-amber-500/40",
  medium: "bg-amber-400/10 text-amber-200 ring-amber-400/30",
  low: "bg-teal-500/15 text-teal-300 ring-teal-500/40",
  unknown: "bg-slate-500/15 text-slate-300 ring-slate-500/40",
  neutral: "bg-slate-500/15 text-slate-300 ring-slate-500/40",
  teal: "bg-teal-500/15 text-teal-300 ring-teal-500/40",
  amber: "bg-amber-500/15 text-amber-300 ring-amber-500/40",
};
export function Badge({ tone = "neutral", className, children }: { tone?: keyof typeof toneCls; className?: string; children: React.ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", toneCls[tone], className)}>{children}</span>;
}
export function RiskBadge({ level }: { level: string }) {
  return <Badge tone={riskTone(level)}>{level || "Unknown"} risk</Badge>;
}

/* Label + inputs */
export function Label({ htmlFor, children }: { htmlFor?: string; children: React.ReactNode }) {
  return <label htmlFor={htmlFor} className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">{children}</label>;
}
const inputCls = "h-10 w-full rounded-lg border border-slate-600/60 bg-[#0d1420] px-3 text-sm text-slate-100 tabular-nums outline-none focus:border-teal-400/70 focus:ring-2 focus:ring-teal-400/20";
export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, props.className)} />;
}
export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputCls, "appearance-none pr-8", props.className)} />;
}
export function Slider(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input type="range" {...props} className={cx("h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-700 accent-teal-400", props.className)} />;
}

/* Tabs (segmented) */
export function Tabs<T extends string>({ value, onChange, options, ariaLabel }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; ariaLabel: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex rounded-lg border border-slate-600/60 bg-[#0d1420] p-1">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cx("rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
            value === o.value ? "bg-teal-500 text-[#06201c]" : "text-slate-300 hover:text-white")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* Table */
export function TableWrap({ children }: { children: React.ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">{children}</table></div>;
}
export function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={cx("border-b border-slate-700/50 px-4 py-2.5 text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase", right && "text-right")}>{children}</th>;
}
export function Td({ children, right, className }: { children: React.ReactNode; right?: boolean; className?: string }) {
  return <td className={cx("border-b border-slate-700/30 px-4 py-2.5 align-top text-slate-200 tabular-nums", right && "text-right", className)}>{children}</td>;
}

/* Progress bar */
export function Bar({ pct, tone = "teal", className }: { pct: number; tone?: "teal" | "amber" | "red" | "slate"; className?: string }) {
  const c = { teal: "bg-teal-400", amber: "bg-amber-400", red: "bg-red-400", slate: "bg-slate-400" }[tone];
  return (
    <div className={cx("h-2 overflow-hidden rounded-full bg-slate-700/60", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx("h-full rounded-full transition-[width] duration-500", c)} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-lg bg-slate-700/40", className)} />;
}
