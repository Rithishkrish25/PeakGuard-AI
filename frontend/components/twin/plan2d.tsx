"use client";
import type { MachineGroup } from "@/lib/api";
import { fmtKva, fmtPct } from "@/lib/format";
import { ZONES, groupById, heatColor, heatOpacity } from "./zones";

/** High-quality 2D factory plan fallback — same groups, heat colours, clicks. */
export function Plan2D({ groups, selected, onSelect }: {
  groups: MachineGroup[]; selected: string | null; onSelect: (id: string) => void;
}) {
  return (
    <svg viewBox="0 0 100 64" className="h-auto w-full" role="group" aria-label="2D factory plan. Select a machine group.">
      <defs>
        <pattern id="floorGrid" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M4 0H0V4" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="0.15" />
        </pattern>
      </defs>
      <rect x="1" y="1" width="98" height="62" rx="1.5" fill="#1b2947" stroke="#475569" strokeWidth="0.4" />
      <rect x="1" y="1" width="98" height="62" fill="url(#floorGrid)" />
      {/* aisles / safety lines */}
      <line x1="3" y1="45.5" x2="97" y2="45.5" stroke="#eab308" strokeWidth="0.35" strokeDasharray="1.6 1" opacity="0.65" />
      <line x1="50" y1="3" x2="50" y2="61" stroke="#eab308" strokeWidth="0.35" strokeDasharray="1.6 1" opacity="0.45" />
      <text x="50" y="5.2" textAnchor="middle" fontSize="2.4" fill="#8b9bb4" letterSpacing="0.3">MAIN SHED — PRODUCTION FLOOR</text>

      {ZONES.map((z) => {
        const g = groupById(groups, z.id);
        const pct = g?.peak_contribution_pct ?? 0;
        const isSel = selected === z.id;
        // mini machine glyphs
        const cols = Math.max(2, Math.floor(z.pw / 6));
        const rows = Math.max(1, Math.floor(z.ph / 6));
        return (
          <g key={z.id} role="button" tabIndex={0} aria-label={`${z.label}${g ? `, ${fmtKva(g.load_kva)}, ${fmtPct(pct)} of peak` : ""}`}
            onClick={() => onSelect(z.id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(z.id); } }}
            className="cursor-pointer outline-none">
            <rect x={z.px} y={z.py} width={z.pw} height={z.ph} rx="1"
              fill={heatColor(pct)} fillOpacity={heatOpacity(pct) + 0.12}
              stroke={isSel ? "#2dd4bf" : z.accent} strokeWidth={isSel ? 0.7 : 0.35} />
            {Array.from({ length: cols * rows }).map((_, i) => {
              const cx = z.px + 3 + (i % cols) * ((z.pw - 5) / Math.max(1, cols - 1 || 1));
              const cy = z.py + 5 + Math.floor(i / cols) * ((z.ph - 8) / Math.max(1, rows - 1 || 1));
              return <rect key={i} x={cx - 1.6} y={cy - 1.1} width="3.2" height="2.2" rx="0.4" fill="#334155" stroke="#64748b" strokeWidth="0.18" />;
            })}
            <text x={z.px + z.pw / 2} y={z.py + 3.4} textAnchor="middle" fontSize="2.7" fontWeight="700" fill="#e8eef7">{z.label}</text>
            <text x={z.px + z.pw / 2} y={z.py + z.ph - 1.6} textAnchor="middle" fontSize="2.0" fill="#cbd5e1">
              {g ? `${fmtKva(g.load_kva)} · ${fmtPct(pct)}` : "no data"}
            </text>
          </g>
        );
      })}

      {/* transformer + electrical room annotations */}
      <g>
        <rect x="80" y="29" width="14" height="8" rx="1" fill="#24344f" stroke="#64748b" strokeWidth="0.3" />
        <text x="87" y="32.6" textAnchor="middle" fontSize="2.2" fontWeight="700" fill="#e8eef7">Electrical</text>
        <text x="87" y="35.4" textAnchor="middle" fontSize="2" fill="#8b9bb4">room · MCC</text>
        <circle cx="55" cy="33" r="2.6" fill="#24344f" stroke="#f59e0b" strokeWidth="0.35" />
        <text x="55" y="34" textAnchor="middle" fontSize="2.2" fontWeight="700" fill="#f59e0b">TX</text>
        <text x="55" y="38.5" textAnchor="middle" fontSize="2" fill="#8b9bb4">Transformer feed</text>
      </g>
    </svg>
  );
}
