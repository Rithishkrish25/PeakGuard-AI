import type { MachineGroup } from "@/lib/api";

/** Shared factory layout for the 3D twin and the 2D plan fallback. */
export interface ZoneDef {
  id: string; label: string;
  /** 3D centre + footprint (world units) */
  x: number; z: number; w: number; d: number;
  /** 2D plan rectangle in a 100x64 viewBox */
  px: number; py: number; pw: number; ph: number;
  accent: string;
}

export const ZONES: ZoneDef[] = [
  { id: "looms", label: "Looms", x: -15, z: -3, w: 26, d: 22, px: 6, py: 10, pw: 38, ph: 34, accent: "#2f7f7a" },
  { id: "compressors", label: "Compressors", x: 13, z: -11, w: 15, d: 10, px: 58, py: 8, pw: 20, ph: 15, accent: "#b07a2a" },
  { id: "chillers", label: "Chillers", x: 26.5, z: -10, w: 9, d: 13, px: 80, py: 8, pw: 14, ph: 19, accent: "#4a6d8c" },
  { id: "motors", label: "Motors", x: -20, z: 14.5, w: 15, d: 7, px: 6, py: 48, pw: 22, ph: 11, accent: "#5b6b7d" },
  { id: "pumps", label: "Pumps", x: -2, z: 14.5, w: 14, d: 7, px: 31, py: 48, pw: 20, ph: 11, accent: "#3d7a5c" },
  { id: "others", label: "Auxiliary / Others", x: 16, z: 12.5, w: 20, d: 11, px: 58, py: 40, pw: 36, ph: 19, accent: "#6d5b8c" },
];

export function zoneFor(id: string): ZoneDef | undefined {
  return ZONES.find((z) => z.id === id);
}

/** Heat colour/opacity from peak-contribution share. Teal → amber → red. */
export function heatColor(contributionPct: number): string {
  if (contributionPct >= 30) return "#ef4444";
  if (contributionPct >= 20) return "#f59e0b";
  if (contributionPct >= 12) return "#eab308";
  return "#2dd4bf";
}
export function heatOpacity(contributionPct: number): number {
  return Math.min(0.42, 0.06 + contributionPct / 90);
}
export function groupById(groups: MachineGroup[], id: string): MachineGroup | undefined {
  return groups.find((g) => g.id === id);
}
