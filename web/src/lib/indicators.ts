// Small indicator math for the chart. Cheap enough to run in the browser
// on a few hundred candles; the heavy math lives in the Python worker.

export interface Candle {
  time: number; // unix seconds (candle open)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export function ema(values: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  const out: (number | null)[] = [];
  let prev: number | null = null;
  values.forEach((v, i) => {
    prev = prev === null ? v : v * k + prev * (1 - k);
    out.push(i >= period - 1 ? prev : null);
  });
  return out;
}

/** RSI with Wilder smoothing, like the worker and most charts. */
export function rsi(values: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = [null];
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    const gain = Math.max(d, 0);
    const loss = Math.max(-d, 0);
    if (i <= period) {
      avgGain += gain / period;
      avgLoss += loss / period;
      out.push(i === period ? 100 - 100 / (1 + avgGain / (avgLoss || 1e-12)) : null);
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      out.push(100 - 100 / (1 + avgGain / (avgLoss || 1e-12)));
    }
  }
  return out;
}

export const INTERVAL_SECONDS: Record<string, number> = { "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };

export async function fetchCandles(symbol: string, interval: string, limit: number, endTime?: number): Promise<Candle[]> {
  const params = new URLSearchParams({ symbol, interval, limit: String(limit) });
  if (endTime) params.set("endTime", String(endTime * 1000));
  const res = await fetch(`https://data-api.binance.vision/api/v3/klines?${params}`);
  if (!res.ok) throw new Error(`Binance ${res.status}`);
  const rows: (string | number)[][] = await res.json();
  return rows.map((r) => ({
    time: Math.floor(Number(r[0]) / 1000),
    open: Number(r[1]),
    high: Number(r[2]),
    low: Number(r[3]),
    close: Number(r[4]),
    volume: Number(r[5]),
  }));
}
