"use client";
import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";

export const CHART_COLORS = {
  teal: "#2dd4bf", amber: "#f59e0b", red: "#f87171", slate: "#94a3b8",
  blue: "#7dd3fc", grid: "rgba(148,163,184,0.14)", axis: "#8b9bb4",
};

export function baseOption(): EChartsOption {
  return {
    backgroundColor: "transparent",
    textStyle: { fontFamily: "Inter, system-ui, sans-serif", color: "#cbd5e1" },
    grid: { left: 8, right: 16, top: 36, bottom: 4, containLabel: true },
    legend: { top: 0, right: 0, textStyle: { color: "#a8b8d0", fontSize: 11 }, icon: "roundRect", itemWidth: 14, itemHeight: 4 },
    tooltip: {
      trigger: "axis", backgroundColor: "#0d1420", borderColor: "rgba(100,116,139,0.5)",
      textStyle: { color: "#e2e8f0", fontSize: 12 },
      axisPointer: { lineStyle: { color: "rgba(148,163,184,0.5)" } },
    },
    xAxis: {
      type: "category", boundaryGap: false,
      axisLine: { lineStyle: { color: "rgba(100,116,139,0.4)" } },
      axisLabel: { color: CHART_COLORS.axis, fontSize: 10, hideOverlap: true },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value", scale: true,
      splitLine: { lineStyle: { color: CHART_COLORS.grid } },
      axisLabel: { color: CHART_COLORS.axis, fontSize: 10 },
    },
    animationDuration: 500,
  };
}

/** Thin ECharts host: init once, setOption on change, resize via observer. */
export function EChart({ option, height = 320, ariaLabel }: { option: EChartsOption; height?: number; ariaLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: "canvas" });
    chartRef.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => { ro.disconnect(); chart.dispose(); chartRef.current = null; };
  }, []);

  useEffect(() => { chartRef.current?.setOption(option, { notMerge: true }); }, [option]);

  return <div ref={ref} role="img" aria-label={ariaLabel} style={{ height }} className="w-full" />;
}
