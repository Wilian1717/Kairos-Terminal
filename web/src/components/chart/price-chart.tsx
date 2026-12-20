"use client";

import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";

import { plain, priceStep } from "@/lib/format";
import { INTERVAL_SECONDS, ema, fetchCandles, rsi, type Candle } from "@/lib/indicators";
import type { Currency } from "@/lib/types";

import { Hint } from "../hint";

export interface ChartLevels {
  entry?: number | null;
  stop?: number | null;
  tps?: { n: number; price: number; hit_rate: number | null }[];
  supports?: number[];
  resistances?: number[];
  /** The buy, stop and target lines are your own numbers (Trade it myself) */
  mine?: boolean;
}

export interface ChartMarker {
  time: number; // unix seconds
  kind: "PUMP" | "DUMP" | "fill";
  color: string;
  text?: string;
}

export interface PriceChartProps {
  symbol: string;
  levels?: ChartLevels;
  markers?: ChartMarker[];
  currency: Currency;
  rate: number;
  defaultInterval?: "15m" | "1h" | "4h" | "1d";
  /** Show candles up to this time instead of live (trade pages) */
  endTime?: number;
  live?: boolean;
}

const COLORS = {
  up: "#26A69A",
  down: "#EF5350",
  entry: "#4C8DF6",
  muted: "#8A8A8F",
  level: "#5E5E64",
  ema20: "#C8A24A",
  ema50: "#8A8A8F",
};
const LIMITS: Record<string, number> = { "15m": 900, "1h": 500, "4h": 500, "1d": 400 };
const VISIBLE: Record<string, number> = { "15m": 7 * 96, "1h": 7 * 24, "4h": 90, "1d": 180 };
const INTERVALS = ["15m", "1h", "4h", "1d"] as const;
const INTERVAL_NAMES: Record<string, string> = { "15m": "15 min", "1h": "1 hour", "4h": "4 hours", "1d": "1 day" };

const ts = (s: number) => s as UTCTimestamp;

/** Price labels in USD or IDR. Only the candles use it: volume and RSI are not money. */
function setPriceFormat(s: ISeriesApi<"Candlestick">, minMove: number, currency: Currency, rate: number) {
  s.applyOptions({ priceFormat: { type: "custom", minMove, formatter: (p: number) => plain(p, currency, rate) } });
}

export default function PriceChart({
  symbol,
  levels,
  markers = [],
  currency,
  rate,
  defaultInterval = "1h",
  endTime,
  live = true,
}: PriceChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const money = useRef({ currency, rate }); // latest values, for the candle effect
  const minMove = useRef(0.01); // smallest price step on the axis
  const chartRef = useRef<IChartApi | null>(null);
  const series = useRef<{
    candles: ISeriesApi<"Candlestick">;
    volume: ISeriesApi<"Histogram">;
    ema20: ISeriesApi<"Line">;
    ema50: ISeriesApi<"Line">;
    rsi: ISeriesApi<"Line">;
    markers: ISeriesMarkersPluginApi<Time>;
  } | null>(null);
  const [interval, setIntervalName] = useState<string>(defaultInterval);
  const [error, setError] = useState<string | null>(null);
  // Props are new objects after every page refresh; compare their content instead
  const levelKey = JSON.stringify(levels ?? null);
  const markerKey = JSON.stringify(markers);

  // Create the chart once
  useEffect(() => {
    if (!box.current) return;
    const chart = createChart(box.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#111113" },
        textColor: COLORS.muted,
        fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
        panes: { separatorColor: "rgba(255,255,255,0.08)" },
      },
      grid: { vertLines: { color: "rgba(255,255,255,0.03)" }, horzLines: { color: "rgba(255,255,255,0.03)" } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "rgba(255,255,255,0.08)" },
      timeScale: { borderColor: "rgba(255,255,255,0.08)", timeVisible: true, secondsVisible: false },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: COLORS.up,
      downColor: COLORS.down,
      borderVisible: false,
      wickUpColor: COLORS.up,
      wickDownColor: COLORS.down,
    });
    setPriceFormat(candles, minMove.current, currency, rate);
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: "",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    const ema20 = chart.addSeries(LineSeries, {
      color: COLORS.ema20,
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    const ema50 = chart.addSeries(LineSeries, {
      color: COLORS.ema50,
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    const rsiSeries = chart.addSeries(
      LineSeries,
      { color: "#B8B8BD", lineWidth: 1, priceLineVisible: false, priceFormat: { type: "price", precision: 0, minMove: 1 } },
      1,
    );
    for (const lvl of [30, 70]) {
      rsiSeries.createPriceLine({ price: lvl, color: COLORS.level, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false });
    }
    chart.panes()[1]?.setHeight(90);
    series.current = { candles, volume, ema20, ema50, rsi: rsiSeries, markers: createSeriesMarkers(candles, []) };
    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = null;
      series.current = null;
    };
    // currency/rate only change the label formatter, handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    money.current = { currency, rate };
    if (series.current) setPriceFormat(series.current.candles, minMove.current, currency, rate);
  }, [currency, rate]);

  // Level lines from the latest report
  useEffect(() => {
    const s = series.current;
    if (!s) return;
    const levels: ChartLevels | null = JSON.parse(levelKey);
    const lines = [] as ReturnType<typeof s.candles.createPriceLine>[];
    const add = (price: number | null | undefined, color: string, title: string, style = LineStyle.Solid) => {
      if (price == null) return;
      lines.push(s.candles.createPriceLine({ price, color, lineWidth: 1, lineStyle: style, axisLabelVisible: true, title }));
    };
    levels?.supports?.forEach((p) => add(p, COLORS.level, "Support", LineStyle.Dashed));
    levels?.resistances?.forEach((p) => add(p, COLORS.level, "Resistance", LineStyle.Dashed));
    const mine = !!levels?.mine;
    add(levels?.entry, COLORS.entry, mine ? "Your buy price" : "Buy");
    add(levels?.stop, COLORS.down, mine ? "Your stop loss" : "Stop loss");
    levels?.tps?.forEach((tp) =>
      add(
        tp.price,
        COLORS.up,
        mine ? `Your target ${tp.n}` : `Target ${tp.n}${tp.hit_rate != null ? ` · ${Math.round(tp.hit_rate * 100)}%` : ""}`,
        LineStyle.Dashed,
      ),
    );
    return () => lines.forEach((l) => s.candles.removePriceLine(l));
  }, [levelKey]);

  // Candles for the chosen interval, then live updates over the websocket
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let data: Candle[] = [];
    const markers: ChartMarker[] = JSON.parse(markerKey);

    const render = (fitRange: boolean) => {
      const s = series.current;
      if (!s || !data.length) return;
      const closes = data.map((c) => c.close);
      const e20 = ema(closes, 20);
      const e50 = ema(closes, 50);
      const r = rsi(closes, 14);
      s.candles.setData(data.map((c) => ({ time: ts(c.time), open: c.open, high: c.high, low: c.low, close: c.close })));
      s.volume.setData(
        data.map((c) => ({
          time: ts(c.time),
          value: c.volume,
          color: c.close >= c.open ? "rgba(38,166,154,0.35)" : "rgba(239,83,80,0.35)",
        })),
      );
      s.ema20.setData(data.flatMap((c, i) => (e20[i] == null ? [] : [{ time: ts(c.time), value: e20[i] as number }])));
      s.ema50.setData(data.flatMap((c, i) => (e50[i] == null ? [] : [{ time: ts(c.time), value: e50[i] as number }])));
      s.rsi.setData(data.flatMap((c, i) => (r[i] == null ? [] : [{ time: ts(c.time), value: r[i] as number }])));
      // Markers snap to the candle that contains them
      const step = INTERVAL_SECONDS[interval];
      const first = data[0].time;
      const ms: SeriesMarker<Time>[] = markers
        .filter((m) => m.time >= first)
        .map((m) => ({
          time: ts(Math.floor(m.time / step) * step),
          position: m.kind === "DUMP" ? "aboveBar" : "belowBar",
          shape: m.kind === "DUMP" ? "arrowDown" : m.kind === "PUMP" ? "arrowUp" : "circle",
          color: m.color,
          text: m.text,
        }));
      ms.sort((a, b) => (a.time as number) - (b.time as number));
      s.markers.setMarkers(ms);
      if (fitRange) {
        // Decimals follow the coin's price: 2 for BTC, 4 for XRP, 6 for tiny coins
        minMove.current = priceStep(data[data.length - 1].close);
        setPriceFormat(s.candles, minMove.current, money.current.currency, money.current.rate);
        const n = data.length;
        chartRef.current?.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - VISIBLE[interval]), to: n + 2 });
      }
    };

    fetchCandles(symbol, interval, LIMITS[interval], endTime)
      .then((rows) => {
        if (cancelled) return;
        data = rows;
        setError(null);
        render(true);
        if (!live || endTime) return;
        ws = new WebSocket(`wss://data-stream.binance.vision/ws/${symbol.toLowerCase()}@kline_${interval}`);
        ws.onmessage = (ev) => {
          const k = JSON.parse(ev.data).k;
          if (!k) return;
          const c: Candle = {
            time: Math.floor(k.t / 1000),
            open: +k.o,
            high: +k.h,
            low: +k.l,
            close: +k.c,
            volume: +k.v,
          };
          const last = data[data.length - 1];
          if (last && last.time === c.time) data[data.length - 1] = c;
          else if (!last || c.time > last.time) data.push(c);
          render(false);
        };
      })
      .catch(() => !cancelled && setError("Live prices are unavailable right now."));

    return () => {
      cancelled = true;
      ws?.close();
    };
  }, [symbol, interval, endTime, live, markerKey]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1" role="group" aria-label="Candle size">
          {INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => setIntervalName(iv)}
              aria-pressed={interval === iv}
              className={`num rounded-md px-2 py-1 text-xs transition-colors ${
                interval === iv ? "bg-raised text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {INTERVAL_NAMES[iv]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <i className="inline-block h-px w-3 bg-gold" /> Average 20
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-px w-3 bg-muted-foreground" /> Average 50
          </span>
          <Hint term="average" />
        </div>
      </div>
      <div ref={box} className="h-[340px] w-full overflow-hidden rounded-lg md:h-[460px]" />
      {error && <p className="text-xs text-down">{error}</p>}
      <details className="group text-sm text-muted-foreground">
        <summary className="cursor-pointer list-none text-xs hover:text-foreground">
          <span className="group-open:hidden">+ How to read this chart</span>
          <span className="hidden group-open:inline">- How to read this chart</span>
        </summary>
        <ul className="mt-2 flex flex-col gap-1.5 leading-relaxed">
          <li>
            Each bar is {INTERVAL_NAMES[interval]}. <span className="text-up">Green</span>: the price went up in that time.{" "}
            <span className="text-down">Red</span>: it went down. The thin lines show the highest and lowest price.
          </li>
          <li>
            <span className="text-gold">Gold</span> and gray lines: the average price of the last 20 and 50 bars. Price above them
            usually means an uptrend.
          </li>
          <li>Gray dashed lines: support (a floor where the price often bounced up) and resistance (a ceiling where it often turned down).</li>
          {levels?.mine ? (
            <li>
              Your plan: <span className="text-down">red</span> is your stop loss, <span className="text-up">green</span> dashed lines your
              targets, and <span className="text-entry">blue</span> your buy price when you buy at a price. They move as you type.
            </li>
          ) : (
            <li>
              On a PUMP call: <span className="text-entry">blue</span> is the buy price, <span className="text-down">red</span> the stop
              loss, <span className="text-up">green</span> dashed lines the targets with how often each was reached before.
            </li>
          )}
          <li>Arrows: past calls. Green turned out well, red badly, gray had no practice trade.</li>
          <li>Bottom bars: volume, how much was traded. Bottom panel: RSI speed meter. Above 70 the price rose fast, below 30 it fell fast.</li>
        </ul>
      </details>
    </div>
  );
}
