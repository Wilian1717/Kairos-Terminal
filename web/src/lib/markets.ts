"use client";

// Every Binance coin traded against USDT: public market data, no key, loaded
// by the viewer's own browser (nothing runs on the server or the worker).

export const SYMBOL_RE = /^[A-Z0-9]{2,15}USDT$/;
/** Same as the worker (config.py MIN_QUOTE_VOLUME_USD): smaller coins get no call. */
export const BIG_COIN_USD = 50_000_000;

export interface Market {
  symbol: string;
  price: number;
  change: number; // 24h, %
  volume: number; // 24h, in USDT
}

// Fetched once per visit, shared by the search box and the Coins page
let marketsPromise: Promise<Market[]> | null = null;
export function loadMarkets(): Promise<Market[]> {
  marketsPromise ??= fetch("https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI")
    .then((r) => (r.ok ? r.json() : []))
    .then((rows: { symbol: string; lastPrice: string; openPrice: string; quoteVolume: string }[]) =>
      rows
        .filter((t) => SYMBOL_RE.test(t.symbol) && +t.quoteVolume > 0)
        .map((t) => ({
          symbol: t.symbol,
          price: +t.lastPrice,
          change: +t.openPrice ? (+t.lastPrice / +t.openPrice - 1) * 100 : 0,
          volume: +t.quoteVolume,
        }))
        .sort((a, b) => b.volume - a.volume),
    )
    .catch(() => {
      marketsPromise = null; // try again next time
      return [];
    });
  return marketsPromise;
}
