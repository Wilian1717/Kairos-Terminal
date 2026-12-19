"use client";

import { ColorType, LineSeries, createChart, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";

export interface EquityPoint {
  time: string;
  equity: number;
}

/** Account value over time as % change from the start (1.0 = 0%). */
export default function EquityChart({ points, compare }: { points: EquityPoint[]; compare?: EquityPoint[] }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!box.current || points.length < 2) return;
    const chart = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#111113" }, textColor: "#8A8A8F" },
      grid: { vertLines: { color: "rgba(255,255,255,0.03)" }, horzLines: { color: "rgba(255,255,255,0.03)" } },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.08)" },
      timeScale: { borderColor: "rgba(255,255,255,0.08)" },
      localization: { priceFormatter: (p: number) => `${p >= 0 ? "+" : ""}${p.toFixed(1)}%` },
    });
    const toData = (pts: EquityPoint[]) => {
      const seen = new Map<number, number>();
      for (const p of pts) seen.set(Math.floor(new Date(p.time).getTime() / 1000), (p.equity - 1) * 100);
      return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ time: t as UTCTimestamp, value: v }));
    };
    const last = points[points.length - 1].equity;
    chart
      .addSeries(LineSeries, { color: last >= 1 ? "#26A69A" : "#EF5350", lineWidth: 2, priceLineVisible: false })
      .setData(toData(points));
    if (compare && compare.length > 1) {
      chart
        .addSeries(LineSeries, { color: "#8A8A8F", lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false })
        .setData(toData(compare));
    }
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points, compare]);

  if (points.length < 2) {
    return <p className="py-10 text-center text-sm text-muted-foreground">The curve appears after the first closed trade.</p>;
  }
  return <div ref={box} className="h-[260px] w-full overflow-hidden rounded-lg" />;
}
