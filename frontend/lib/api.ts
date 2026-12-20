/**
 * PeakGuard AI API client — typed exactly to the backend contract.
 * Base URL: NEXT_PUBLIC_API_URL || http://localhost:8000
 * No fallback/fake data anywhere: failures surface as ApiError so pages can
 * show an honest offline state with retry.
 */

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/* ------------------------------- Types ---------------------------------- */

export interface Health { status: string; model_version: string; data_rows: number; synthetic_data: boolean }

export interface Recommendation {
  id: string; title: string; machine_group: string; action: string;
  delay_minutes: number; peak_reduction_kva: number; monthly_saving_inr: number;
  tradeoff: string; confidence: number;
}
export interface MachineGroup {
  id: string; name: string; load_kw: number; load_kva: number; status: string;
  peak_contribution_pct: number; recommended_action: string;
}
export interface Tariff {
  demand_charge_inr_per_kva_month: number; energy_charge_inr_per_kwh: number;
  peak_hour_charge_inr_per_kwh: number; penalty_note: string; disclaimer: string;
}
export interface CommandCentre {
  as_of: string; current_load_kw: number; current_load_kva: number; power_factor: number;
  contract_demand_kva: number; recorded_max_demand_kva: number; headroom_kva: number; headroom_pct: number;
  today_predicted_peak_kva: number; today_predicted_peak_time: string;
  risk_level: string; risk_probability: number; estimated_bill_impact_inr: number;
  urgent_recommendations: Recommendation[]; machine_groups: MachineGroup[];
  tariff: Tariff; synthetic_data: boolean;
}

export type Horizon = "24h" | "7d";
export interface ForecastPoint {
  timestamp: string; actual_kva: number | null; predicted_kva: number;
  lower_kva: number; upper_kva: number; peak_risk_probability: number; is_peak_marker: boolean;
}
export interface Forecast {
  horizon: string; generated_at: string; model_version: string; points: ForecastPoint[];
  summary: { predicted_peak_kva: number; predicted_peak_time: string; contract_demand_kva: number };
}

export interface PeakRiskInterval {
  start: string; end: string; predicted_peak_kva: number; risk_probability: number;
  causes: string[]; machine_groups: string[]; recommended_action: string; alert_text: string;
}
export interface PeakRisk { threshold_kva: number; intervals: PeakRiskInterval[] }

export interface RecommendationsResponse {
  recommendations: Recommendation[]; baseline_peak_kva: number;
  optimised_peak_kva: number; total_monthly_saving_inr: number;
}

export interface WhatIfInput {
  machine_group: string; delay_minutes: number; production_level_pct: number; temperature_c: number;
  contract_demand_kva: number; demand_charge_inr_per_kva: number; energy_charge_inr_per_kwh: number;
}
export interface WhatIfPoint { timestamp: string; baseline_kva: number; simulated_kva: number }
export interface WhatIfResult {
  baseline_peak_kva: number; simulated_peak_kva: number; peak_reduction_kva: number;
  monthly_saving_inr: number; risk_level: string; explanation: string; points: WhatIfPoint[];
}

export interface ModelMetric {
  name: string; mae: number; rmse: number; smape: number;
  peak_recall: number; false_alarm_rate: number; peak_magnitude_error_kva: number;
}
export interface ModelPerformance {
  model_version: string; trained_at: string; explainability_method: string;
  split: { train_start: string; train_end: string; validation_start: string; validation_end: string; test_start: string; test_end: string; strategy: string };
  models: ModelMetric[]; selected_model: string;
  feature_importance: { feature: string; importance: number }[];
  backtest: { date: string; actual_peak_kva: number; predicted_peak_kva: number; error_kva: number; detected: boolean }[];
  anomaly_summary: { method: string; count: number; examples: { timestamp: string; load_kva: number; reason: string }[] };
  limitations: string[];
}

export interface UploadResult {
  valid: boolean; rows: number; columns: string[]; issues: string[];
  quality: { missing_pct: number; duplicate_timestamps: number; date_range: string | { start: string; end: string } | null; numeric_columns_ok: boolean };
  preview: Record<string, string | number | null>[];
}
export interface RetrainResult { status: string; message: string; job_id: string }

export interface AlertItem { id: string; timestamp: string; severity: string; title: string; message: string; status: string }
export interface AlertsResponse { alerts: AlertItem[] }

export interface MonthlyReport {
  month: string; recorded_max_demand_kva: number; contract_demand_kva: number;
  estimated_demand_charge_inr: number; estimated_energy_charge_inr: number; estimated_total_inr: number;
  potential_saving_inr: number;
  peak_events: { timestamp: string; load_kva: number; cause: string }[];
  synthetic_data: boolean; tariff_disclaimer: string;
}

export const MACHINE_GROUP_IDS = ["compressors", "motors", "looms", "chillers", "pumps", "others"] as const;

/* ----------------------------- Guards ----------------------------------- */

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
export function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
export function hasKeys(v: unknown, keys: readonly string[]): boolean {
  return isRecord(v) && keys.every((k) => k in v);
}
export function isCommandCentre(v: unknown): v is CommandCentre {
  return hasKeys(v, ["current_load_kva", "contract_demand_kva", "machine_groups", "urgent_recommendations", "tariff"])
    && Array.isArray((v as CommandCentre).machine_groups);
}
export function isForecast(v: unknown): v is Forecast {
  return hasKeys(v, ["points", "summary"]) && Array.isArray((v as Forecast).points)
    && (v as Forecast).points.every((p) => isRecord(p) && isNumber(p.predicted_kva) && typeof p.timestamp === "string");
}
export function isWhatIfResult(v: unknown): v is WhatIfResult {
  return hasKeys(v, ["baseline_peak_kva", "simulated_peak_kva", "points"]) && Array.isArray((v as WhatIfResult).points);
}

/* --------------------------- What-if payload ---------------------------- */

export interface WhatIfFormState {
  machineGroup: string; delayMinutes: number; productionLevelPct: number; temperatureC: number;
  contractDemandKva: number; demandCharge: number; energyCharge: number;
}
function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}
/** Pure builder: clamps form values into sane ranges for the API contract. */
export function buildWhatIfPayload(form: WhatIfFormState): WhatIfInput {
  return {
    machine_group: (MACHINE_GROUP_IDS as readonly string[]).includes(form.machineGroup) ? form.machineGroup : "compressors",
    delay_minutes: Math.round(clamp(form.delayMinutes, 0, 240)),
    production_level_pct: Math.round(clamp(form.productionLevelPct, 10, 150)),
    temperature_c: Math.round(clamp(form.temperatureC, 5, 55) * 10) / 10,
    contract_demand_kva: Math.round(clamp(form.contractDemandKva, 50, 20000)),
    demand_charge_inr_per_kva: Math.round(clamp(form.demandCharge, 0, 5000) * 100) / 100,
    energy_charge_inr_per_kwh: Math.round(clamp(form.energyCharge, 0, 100) * 100) / 100,
  };
}

/* ------------------------------ Fetching -------------------------------- */

async function request<T>(path: string, init?: RequestInit, guard?: (v: unknown) => v is T): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { Accept: "application/json", ...(init?.headers ?? {}) },
      signal: init?.signal ?? AbortSignal.timeout(20_000),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw new ApiError("Request timed out. Is the PeakGuard backend running?");
    throw new ApiError(`Cannot reach PeakGuard API at ${API_BASE}. Check the backend is running, then retry.`);
  }
  if (!res.ok) {
    let detail = "";
    try {
      const body: unknown = await res.json();
      if (isRecord(body) && typeof body.detail === "string") detail = body.detail;
      else if (isRecord(body) && typeof body.message === "string") detail = body.message;
    } catch { /* non-JSON error body */ }
    throw new ApiError(detail || `API error ${res.status} on ${path}`, res.status);
  }
  const data: unknown = await res.json().catch(() => { throw new ApiError(`API returned invalid JSON on ${path}`); });
  if (guard && !guard(data)) throw new ApiError(`API response on ${path} did not match the expected contract.`);
  return data as T;
}

export const api = {
  health: () => request<Health>("/health"),
  commandCentre: () => request<CommandCentre>("/api/command-centre", undefined, isCommandCentre),
  forecast: (horizon: Horizon) => request<Forecast>(`/api/forecast?horizon=${horizon}`, undefined, isForecast),
  peakRisk: () => request<PeakRisk>("/api/peak-risk"),
  recommendations: () => request<RecommendationsResponse>("/api/recommendations"),
  whatIf: (payload: WhatIfInput) => request<WhatIfResult>("/api/what-if", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }, isWhatIfResult),
  modelPerformance: () => request<ModelPerformance>("/api/model/performance"),
  upload: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<UploadResult>("/api/data/upload", { method: "POST", body: fd });
  },
  retrain: () => request<RetrainResult>("/api/data/retrain", { method: "POST" }),
  alerts: () => request<AlertsResponse>("/api/alerts"),
  monthlyReport: () => request<MonthlyReport>("/api/report/monthly"),
};

export const downloadUrls = {
  reportCsv: `${API_BASE}/api/report/export.csv`,
  reportHtml: `${API_BASE}/api/report/export.html`,
  sampleCsv: `${API_BASE}/api/data/sample.csv`,
};
