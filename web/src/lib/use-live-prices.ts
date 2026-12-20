"use client";

import { useEffect, useState } from "react";

export interface Tick {
  price: number;
  change: number; // 24h change, %
  high?: number; // highest price in the last 24 hours
  low?: number; // lowest price in the last 24 hours
  quoteVolume?: number; // traded in the last 24 hours, in USDT
  /** the last price move: 1 up, -1 down, 0 not known yet (colors the big price like Binance) */
  dir?: 1 | -1 | 0;
}

/** Live prices for some coins: one Binance websocket on the viewer's own
 *  connection (public market data, no key). */
export function useLivePrices(symbols: string[]): Record<string, Tick> {
  const [ticks, setTicks] = useState<Record<string, Tick>>({});
  const key = [...new Set(symbols)].sort().join(",");

  useEffect(() => {
    const list = key.split(",").filter(Boolean);
    if (!list.length) return;
    let cancelled = false;
    const q = encodeURIComponent(JSON.stringify(list));
    fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${q}&type=MINI`)
      .then((r) => (r.ok ? r.json() : []))
      .then(
        (rows: { symbol: string; lastPrice: string; openPrice: string; highPrice: string; lowPrice: string; quoteVolume: string }[]) => {
          if (cancelled) return;
          const init: Record<string, Tick> = {};
          for (const t of rows) {
            const last = +t.lastPrice;
            init[t.symbol] = {
              price: last,
              change: (last / +t.openPrice - 1) * 100,
              high: +t.highPrice,
              low: +t.lowPrice,
              quoteVolume: +t.quoteVolume,
              dir: 0,
            };
          }
          setTicks((prev) => ({ ...init, ...prev }));
        },
      )
      .catch(() => {});
    const streams = list.map((s) => `${s.toLowerCase()}@miniTicker`).join("/");
    const ws = new WebSocket(`wss://data-stream.binance.vision/stream?streams=${streams}`);
    ws.onmessage = (ev) => {
      const d = JSON.parse(ev.data).data;
      if (!d?.s) return;
      const last = +d.c;
      setTicks((prev) => {
        const old = prev[d.s];
        const dir = !old ? 0 : last > old.price ? 1 : last < old.price ? -1 : (old.dir ?? 0);
        return {
          ...prev,
          [d.s]: { price: last, change: (last / +d.o - 1) * 100, high: +d.h, low: +d.l, quoteVolume: +d.q, dir },
        };
      });
    };
    return () => {
      cancelled = true;
      ws.close();
    };
  }, [key]);

  return ticks;
}
