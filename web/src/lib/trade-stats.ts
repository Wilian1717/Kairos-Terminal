// Totals for a list of practice trades, in money (see trade-math.ts).

import type { Trade } from "./types";

export interface Totals {
  finished: number;
  open: number;
  won: number;
  lost: number;
  winRate: number | null;
  profit: number; // all finished trades, after fees
  valueNow: number; // start + profit
  best: { trade: Trade; profit: number } | null;
  worst: { trade: Trade; profit: number } | null;
  avgWin: number | null;
  avgLoss: number | null;
  avgHoldHours: number | null;
}

export function totals(trades: Trade[], money: Map<string, { profit: number | null }>, startUsd: number): Totals {
  const done = trades
    .filter((t) => t.status === "closed" && money.get(t.id)?.profit != null)
    .map((t) => ({ trade: t, profit: money.get(t.id)!.profit as number }));
  const wins = done.filter((d) => d.profit > 0);
  const losses = done.filter((d) => d.profit <= 0);
  const profit = done.reduce((s, d) => s + d.profit, 0);
  const sorted = [...done].sort((a, b) => b.profit - a.profit);
  const holds = done
    .filter((d) => d.trade.closed_at)
    .map((d) => (new Date(d.trade.closed_at as string).getTime() - new Date(d.trade.opened_at).getTime()) / 3600e3);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    finished: done.length,
    open: trades.filter((t) => t.status === "open").length,
    won: wins.length,
    lost: losses.length,
    winRate: done.length ? wins.length / done.length : null,
    profit,
    valueNow: startUsd + profit,
    best: sorted[0] ?? null,
    worst: sorted.length > 1 ? sorted[sorted.length - 1] : null,
    avgWin: avg(wins.map((d) => d.profit)),
    avgLoss: avg(losses.map((d) => d.profit)),
    avgHoldHours: avg(holds),
  };
}

export function hoursText(h: number | null): string {
  if (h == null) return "n/a";
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${(h / 24).toFixed(1)} days`;
}
