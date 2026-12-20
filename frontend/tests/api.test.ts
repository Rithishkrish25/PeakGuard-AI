import { describe, expect, it } from "vitest";
import { buildWhatIfPayload, isCommandCentre, isForecast, isWhatIfResult } from "@/lib/api";

describe("buildWhatIfPayload", () => {
  const base = {
    machineGroup: "looms", delayMinutes: 45, productionLevelPct: 95, temperatureC: 36.24,
    contractDemandKva: 1250, demandCharge: 375.555, energyCharge: 7.456,
  };
  it("maps form state to the API contract shape", () => {
    expect(buildWhatIfPayload(base)).toEqual({
      machine_group: "looms", delay_minutes: 45, production_level_pct: 95, temperature_c: 36.2,
      contract_demand_kva: 1250, demand_charge_inr_per_kva: 375.56, energy_charge_inr_per_kwh: 7.46,
    });
  });
  it("clamps out-of-range values", () => {
    const p = buildWhatIfPayload({ ...base, delayMinutes: 9999, productionLevelPct: 500, temperatureC: 200, contractDemandKva: 1 });
    expect(p.delay_minutes).toBe(240);
    expect(p.production_level_pct).toBe(150);
    expect(p.temperature_c).toBe(55);
    expect(p.contract_demand_kva).toBe(50);
  });
  it("falls back to a known machine group and survives NaN", () => {
    const p = buildWhatIfPayload({ ...base, machineGroup: "unknown-thing", delayMinutes: Number.NaN });
    expect(p.machine_group).toBe("compressors");
    expect(p.delay_minutes).toBe(0);
  });
});

describe("response guards", () => {
  it("accepts a contract-shaped command centre", () => {
    expect(isCommandCentre({
      current_load_kva: 800, contract_demand_kva: 1000, machine_groups: [], urgent_recommendations: [], tariff: {},
    })).toBe(true);
  });
  it("rejects malformed payloads instead of rendering fake data", () => {
    expect(isCommandCentre(null)).toBe(false);
    expect(isCommandCentre({ current_load_kva: 800 })).toBe(false);
    expect(isCommandCentre("ok")).toBe(false);
  });
  it("validates forecast points", () => {
    expect(isForecast({ points: [{ timestamp: "2026-12-14T09:00:00+05:30", predicted_kva: 900 }], summary: {} })).toBe(true);
    expect(isForecast({ points: [{ timestamp: 123, predicted_kva: "900" }], summary: {} })).toBe(false);
    expect(isForecast({ points: "nope", summary: {} })).toBe(false);
  });
  it("validates what-if results", () => {
    expect(isWhatIfResult({ baseline_peak_kva: 1000, simulated_peak_kva: 920, points: [] })).toBe(true);
    expect(isWhatIfResult({ baseline_peak_kva: 1000 })).toBe(false);
  });
});
