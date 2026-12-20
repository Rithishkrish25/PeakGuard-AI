/** Indian-format helpers. All values come from the API; these only format. */

const inrFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inrFmt2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtINR(value: number | null | undefined, opts?: { decimals?: boolean }): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  return `${sign}₹${(opts?.decimals ? inrFmt2 : inrFmt).format(abs)}`;
}

/** Compact Indian units: ₹1.24 L, ₹3.5 Cr for large bill impacts. */
export function fmtINRCompact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}k`;
  return fmtINR(value);
}

export function fmtNum(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

export function fmtKva(v: number | null | undefined, digits = 0): string {
  return v == null || !Number.isFinite(v) ? "—" : `${fmtNum(v, digits)} kVA`;
}
export function fmtKw(v: number | null | undefined, digits = 0): string {
  return v == null || !Number.isFinite(v) ? "—" : `${fmtNum(v, digits)} kW`;
}
export function fmtPct(v: number | null | undefined, digits = 1): string {
  return v == null || !Number.isFinite(v) ? "—" : `${fmtNum(v, digits)}%`;
}
/** Probability 0–1 → percent string. Values >1 are treated as already-percent. */
export function fmtProb(v: number | null | undefined, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const pct = v <= 1 ? v * 100 : v;
  return `${fmtNum(pct, digits)}%`;
}
export function probToPct(v: number | null | undefined): number {
  if (v == null || !Number.isFinite(v)) return 0;
  return Math.min(100, Math.max(0, v <= 1 ? v * 100 : v));
}

const istTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const istDateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
});
const istDate = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function fmtTimeIST(iso: string | null | undefined): string {
  const d = parse(iso);
  return d ? `${istTime.format(d).toUpperCase()} IST` : "—";
}
export function fmtDateTimeIST(iso: string | null | undefined): string {
  const d = parse(iso);
  return d ? `${istDateTime.format(d).toUpperCase()} IST` : "—";
}
export function fmtDateIST(iso: string | null | undefined): string {
  const d = parse(iso);
  return d ? istDate.format(d) : "—";
}
/** Short axis label, IST. */
export function fmtAxisTime(iso: string): string {
  const d = parse(iso);
  return d ? istTime.format(d).toUpperCase() : iso;
}

export type RiskTone = "critical" | "high" | "medium" | "low" | "unknown";
export function riskTone(level: string | null | undefined): RiskTone {
  const s = (level ?? "").toLowerCase();
  if (s.includes("critical") || s.includes("severe")) return "critical";
  if (s.includes("high")) return "high";
  if (s.includes("medium") || s.includes("moderate") || s.includes("elevated")) return "medium";
  if (s.includes("low") || s.includes("normal") || s.includes("safe")) return "low";
  return "unknown";
}
export function titleCase(s: string): string {
  return s.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
