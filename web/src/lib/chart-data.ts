import type { ChartLevels, ChartMarker } from "@/components/chart/price-chart";
import type { Report, Trade } from "@/lib/types";

const COLOR = { up: "#26A69A", down: "#EF5350", open: "#4C8DF6", none: "#8A8A8F" };

/** Lines for the chart from the latest report (spec 13.2). */
export function reportLevels(r: Report | null): ChartLevels | undefined {
  if (!r) return undefined;
  const pump = r.call === "PUMP";
  return {
    entry: pump ? r.entry : null,
    stop: pump ? r.stop_loss : null,
    tps: pump ? r.tps : [],
    supports: r.levels?.supports?.map((l) => l.price) ?? [],
    resistances: r.levels?.resistances?.map((l) => l.price) ?? [],
  };
}

/** Past calls as arrows, colored by how they turned out. */
export function callMarkers(
  history: Report[],
  trades: Trade[],
  dumps: { report_id: string; success: boolean }[],
): ChartMarker[] {
  const tradeByReport = new Map<string, Trade>();
  for (const t of trades) if (t.report_id && !tradeByReport.has(t.report_id)) tradeByReport.set(t.report_id, t);
  const dumpByReport = new Map(dumps.map((d) => [d.report_id, d.success]));
  const out: ChartMarker[] = [];
  for (const r of history) {
    const time = Math.floor(new Date(r.candle_time).getTime() / 1000);
    if (r.call === "PUMP") {
      const t = tradeByReport.get(r.id);
      const color = !t ? COLOR.none : t.status === "open" ? COLOR.open : (t.r_multiple ?? 0) > 0 ? COLOR.up : COLOR.down;
      out.push({ time, kind: "PUMP", color });
    } else if (r.call === "DUMP") {
      const ok = dumpByReport.get(r.id);
      out.push({ time, kind: "DUMP", color: ok == null ? COLOR.none : ok ? COLOR.up : COLOR.down });
    }
  }
  return out;
}
