"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CallBadge } from "@/components/call-badge";
import { plain } from "@/lib/format";
import type { Call, Currency } from "@/lib/types";

export interface WatchRow {
  symbol: string;
  call: Call | null;
  lowLiquidity: boolean;
}

interface Tick {
  price: number;
  change: number; // 24h change, %
}

/** Watchlist with live prices: one websocket for all coins, on the
 *  viewer's own connection (spec 13.1). */
export default function LiveWatchlist({
  rows,
  selected,
  currency,
  rate,
}: {
  rows: WatchRow[];
  selected: string;
  currency: Currency;
  rate: number;
}) {
  const [ticks, setTicks] = useState<Record<string, Tick>>({});
  const key = rows.map((r) => r.symbol).join(",");

  useEffect(() => {
    const symbols = key.split(",").filter(Boolean);
    if (!symbols.length) return;
    let ws: WebSocket | null = null;
    let cancelled = false;
    const q = encodeURIComponent(JSON.stringify(symbols));
    fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${q}&type=MINI`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: { symbol: string; lastPrice: string; openPrice: string }[]) => {
        if (cancelled) return;
        const init: Record<string, Tick> = {};
        for (const t of list) {
          const last = +t.lastPrice;
          init[t.symbol] = { price: last, change: (last / +t.openPrice - 1) * 100 };
        }
        setTicks(init);
      })
      .catch(() => {});
    const streams = symbols.map((s) => `${s.toLowerCase()}@miniTicker`).join("/");
    ws = new WebSocket(`wss://data-stream.binance.vision/stream?streams=${streams}`);
    ws.onmessage = (ev) => {
      const d = JSON.parse(ev.data).data;
      if (!d?.s) return;
      const last = +d.c;
      setTicks((prev) => ({ ...prev, [d.s]: { price: last, change: (last / +d.o - 1) * 100 } }));
    };
    return () => {
      cancelled = true;
      ws?.close();
    };
  }, [key]);

  return (
    <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
      {rows.map((r) => {
        const t = ticks[r.symbol];
        const active = r.symbol === selected;
        return (
          <li key={r.symbol} className="min-w-36 shrink-0 lg:min-w-0 lg:shrink">
            <Link
              href={`/?s=${r.symbol}`}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 transition-colors duration-150 ease-out lg:border-transparent ${
                active ? "border-border bg-raised" : "border-border hover:bg-raised/60 lg:border-transparent"
              }`}
            >
              <div className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">{r.symbol.replace(/USDT$/, "")}</span>
                <span className="num text-xs text-muted-foreground">
                  {t ? plain(t.price, currency, rate) : <span className="inline-block h-3 w-14 animate-pulse rounded bg-raised" />}
                </span>
              </div>
              <div className="flex flex-col items-end gap-1">
                {r.lowLiquidity ? (
                  <span className="text-[10px] text-muted-foreground" title="Traded less than $50M a day, so no call">Too small</span>
                ) : (
                  <CallBadge call={r.call} size="sm" />
                )}
                <span className={`num text-xs ${t ? (t.change >= 0 ? "text-up" : "text-down") : "text-muted-foreground"}`}>
                  {t ? `${t.change >= 0 ? "+" : ""}${t.change.toFixed(2)}%` : ""}
                </span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
