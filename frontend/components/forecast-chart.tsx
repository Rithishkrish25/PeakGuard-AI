"use client";
import { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { EChart, baseOption, CHART_COLORS } from "@/components/chart";
import type { Forecast } from "@/lib/api";
import { fmtAxisTime, fmtDateTimeIST, fmtKva, fmtProb } from "@/lib/format";

/**
 * Actual vs predicted with uncertainty band (stacked-area technique:
 * invisible lower series + (upper-lower) band), contract-demand markLine,
 * peak markers, and risk probability on a secondary axis.
 */
export function forecastOption(fc: Forecast, opts?: { showRisk?: boolean }): EChartsOption {
  const pts = fc.points;
  const labels = pts.map((p) => fmtAxisTime(p.timestamp));
  const contract = fc.summary.contract_demand_kva;
  const peakIdx = pts.reduce((best, p, i) => (p.predicted_kva > (pts[best]?.predicted_kva ?? -1) ? i : best), 0);
  const showRisk = opts?.showRisk ?? true;

  const series: EChartsOption["series"] = [
    {
      name: "Uncertainty band", type: "line", stack: "band", symbol: "none", silent: true,
      lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 },
      data: pts.map((p) => p.lower_kva), tooltip: { show: false },
    },
    {
      name: "Forecast range", type: "line", stack: "band", symbol: "none", silent: true,
      lineStyle: { opacity: 0 }, areaStyle: { color: "rgba(45,212,191,0.14)" },
      data: pts.map((p) => Math.max(0, p.upper_kva - p.lower_kva)),
    },
    {
      name: "Predicted", type: "line", symbol: "none", smooth: 0.25,
      lineStyle: { color: CHART_COLORS.teal, width: 2.5 }, itemStyle: { color: CHART_COLORS.teal },
      data: pts.map((p) => p.predicted_kva),
      markLine: contract > 0 ? {
        silent: true, symbol: "none",
        lineStyle: { color: CHART_COLORS.amber, type: "dashed", width: 1.5 },
        label: { formatter: `Contract ${Math.round(contract)} kVA`, color: CHART_COLORS.amber, fontSize: 10, position: "insideEndTop" },
        data: [{ yAxis: contract }],
      } : undefined,
      markPoint: {
        symbol: "pin", symbolSize: 44,
        itemStyle: { color: CHART_COLORS.amber },
        label: { color: "#1a1205", fontSize: 10, fontWeight: 700, formatter: (p: { value?: unknown }) => `${Math.round(Number(p.value ?? 0))}` },
        data: [
          ...(pts[peakIdx] ? [{ name: "Predicted peak", coord: [peakIdx, pts[peakIdx].predicted_kva], value: pts[peakIdx].predicted_kva }] : []),
          ...pts.flatMap((p, i) => (p.is_peak_marker && i !== peakIdx ? [{ name: "Peak risk", coord: [i, p.predicted_kva], value: p.predicted_kva }] : [])),
        ],
      },
    },
    {
      name: "Actual", type: "line", symbol: "none", smooth: 0.25, connectNulls: false,
      lineStyle: { color: CHART_COLORS.blue, width: 2 }, itemStyle: { color: CHART_COLORS.blue },
      data: pts.map((p) => p.actual_kva),
    },
  ];
  if (showRisk) {
    series.push({
      name: "Peak risk %", type: "line", yAxisIndex: 1, symbol: "none", smooth: 0.3,
      lineStyle: { color: CHART_COLORS.red, width: 1.5, type: "dotted" }, itemStyle: { color: CHART_COLORS.red },
      areaStyle: { color: "rgba(248,113,113,0.07)" },
      data: pts.map((p) => Math.round((p.peak_risk_probability <= 1 ? p.peak_risk_probability * 100 : p.peak_risk_probability) * 10) / 10),
    });
  }

  return {
    ...baseOption(),
    legend: { top: 0, right: 0, textStyle: { color: "#a8b8d0", fontSize: 11 }, icon: "roundRect", itemWidth: 14, itemHeight: 4,
      data: showRisk ? ["Actual", "Predicted", "Forecast range", "Peak risk %"] : ["Actual", "Predicted", "Forecast range"] },
    tooltip: {
      trigger: "axis", backgroundColor: "#0d1420", borderColor: "rgba(100,116,139,0.5)",
      textStyle: { color: "#e2e8f0", fontSize: 12 },
      formatter: (params: unknown) => {
        const arr = params as { dataIndex: number }[];
        const i = arr[0]?.dataIndex ?? 0;
        const p = pts[i];
        if (!p) return "";
        const rows = [
          `<strong>${fmtDateTimeIST(p.timestamp)}</strong>`,
          p.actual_kva != null ? `Actual: <b>${fmtKva(p.actual_kva)}</b>` : "",
          `Predicted: <b>${fmtKva(p.predicted_kva)}</b>`,
          `Range: ${fmtKva(p.lower_kva)} – ${fmtKva(p.upper_kva)}`,
          `Peak risk: <b>${fmtProb(p.peak_risk_probability)}</b>`,
        ].filter(Boolean);
        return rows.join("<br/>");
      },
    },
    xAxis: { type: "category", boundaryGap: false, data: labels,
      axisLine: { lineStyle: { color: "rgba(100,116,139,0.4)" } },
      axisLabel: { color: CHART_COLORS.axis, fontSize: 10, hideOverlap: true }, axisTick: { show: false } },
    yAxis: [
      { type: "value", scale: true, name: "kVA", nameTextStyle: { color: CHART_COLORS.axis, fontSize: 10 },
        splitLine: { lineStyle: { color: CHART_COLORS.grid } }, axisLabel: { color: CHART_COLORS.axis, fontSize: 10 } },
      { type: "value", min: 0, max: 100, name: "risk %", show: showRisk,
        nameTextStyle: { color: CHART_COLORS.axis, fontSize: 10 },
        splitLine: { show: false }, axisLabel: { color: CHART_COLORS.axis, fontSize: 10, formatter: "{value}%" } },
    ],
    series,
  };
}

export function ForecastChart({ forecast, height = 320, showRisk = true }: { forecast: Forecast; height?: number; showRisk?: boolean }) {
  const option = useMemo(() => forecastOption(forecast, { showRisk }), [forecast, showRisk]);
  return <EChart option={option} height={height} ariaLabel={`Load forecast chart, predicted peak ${fmtKva(forecast.summary.predicted_peak_kva)}`} />;
}
