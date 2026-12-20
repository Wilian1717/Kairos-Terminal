import "server-only";

import { SYMBOL_RE } from "@/lib/data";

// Binance's public market data (no key, no account): the same source the worker uses.
const BINANCE_API_URL = "https://data-api.binance.vision/api/v3";

/** The price right now, in USDT. Read on the server, so the buy price can't be typed in by hand. */
export async function getLivePrice(symbol: string): Promise<number | null> {
  if (!SYMBOL_RE.test(symbol)) return null;
  try {
    const res = await fetch(`${BINANCE_API_URL}/ticker/price?symbol=${symbol}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const p = Number(((await res.json()) as { price?: string }).price);
    return Number.isFinite(p) && p > 0 ? p : null;
  } catch {
    return null;
  }
}

/** The first whole minute, from `fromMs` to now, in which the price fell to `limit`.
 *  Returns its start time (ms), null if it never did (before `untilMs`), or "unknown" if Binance
 *  could not be read. Used before cancelling a waiting order: an order the price
 *  already reached was bought, like on a real exchange. */
export async function firstMinuteAtOrBelow(
  symbol: string,
  limit: number,
  fromMs: number,
  untilMs: number,
): Promise<number | null | "unknown"> {
  if (!SYMBOL_RE.test(symbol)) return "unknown";
  let start = Math.ceil(fromMs / 60000) * 60000; // minutes that began after the order was placed
  const end = Math.min(untilMs, Date.now());
  try {
    for (let page = 0; page < 12 && start < end; page++) {
      const res = await fetch(`${BINANCE_API_URL}/klines?symbol=${symbol}&interval=1m&startTime=${start}&limit=1000`, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return "unknown";
      const rows = (await res.json()) as [number, string, string, string][];
      if (!rows.length) break;
      for (const r of rows) {
        if (r[0] >= end) return null; // after the order ended
        if (Number(r[3]) <= limit) return r[0];
      }
      start = rows[rows.length - 1][0] + 60000;
    }
    return null;
  } catch {
    return "unknown";
  }
}
