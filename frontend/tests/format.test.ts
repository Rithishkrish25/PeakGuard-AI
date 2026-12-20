import { describe, expect, it } from "vitest";
import { fmtINR, fmtINRCompact, fmtKva, fmtProb, fmtTimeIST, probToPct, riskTone } from "@/lib/format";

describe("fmtINR (Indian grouping)", () => {
  it("groups in lakh style", () => {
    expect(fmtINR(123456)).toBe("₹1,23,456");
    expect(fmtINR(1000)).toBe("₹1,000");
    expect(fmtINR(0)).toBe("₹0");
  });
  it("handles negatives and nulls", () => {
    expect(fmtINR(-5000)).toBe("−₹5,000");
    expect(fmtINR(null)).toBe("—");
    expect(fmtINR(undefined)).toBe("—");
    expect(fmtINR(Number.NaN)).toBe("—");
  });
  it("supports decimals for per-kWh charges", () => {
    expect(fmtINR(7.5, { decimals: true })).toBe("₹7.50");
  });
});

describe("fmtINRCompact", () => {
  it("uses k / L / Cr", () => {
    expect(fmtINRCompact(950)).toBe("₹950");
    expect(fmtINRCompact(12_400)).toBe("₹12.4k");
    expect(fmtINRCompact(250_000)).toBe("₹2.50 L");
    expect(fmtINRCompact(15_000_000)).toBe("₹1.50 Cr");
  });
});

describe("units and probability", () => {
  it("formats kVA", () => {
    expect(fmtKva(1234.6)).toBe("1,235 kVA");
    expect(fmtKva(null)).toBe("—");
  });
  it("treats 0–1 as probability and >1 as percent", () => {
    expect(fmtProb(0.82)).toBe("82%");
    expect(fmtProb(82)).toBe("82%");
    expect(probToPct(140)).toBe(100);
    expect(probToPct(-0.2)).toBe(0);
  });
});

describe("IST time", () => {
  it("converts UTC to Asia/Kolkata", () => {
    // 04:00 UTC = 09:30 IST
    expect(fmtTimeIST("2026-12-14T04:00:00Z")).toContain("9:30");
    expect(fmtTimeIST("2026-12-14T04:00:00Z")).toContain("IST");
    expect(fmtTimeIST("not-a-date")).toBe("—");
    expect(fmtTimeIST(null)).toBe("—");
  });
});

describe("riskTone", () => {
  it("maps levels", () => {
    expect(riskTone("Critical")).toBe("critical");
    expect(riskTone("high")).toBe("high");
    expect(riskTone("Moderate")).toBe("medium");
    expect(riskTone("low")).toBe("low");
    expect(riskTone("")).toBe("unknown");
    expect(riskTone(null)).toBe("unknown");
  });
});
