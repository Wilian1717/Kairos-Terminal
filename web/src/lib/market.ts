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
