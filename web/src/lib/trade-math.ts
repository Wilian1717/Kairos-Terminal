// Money for practice trades, worked out from the buys and sells the worker saved.
// Pure functions: used on the server pages and in the live (browser) tables.

import type { Fill, Trade } from "./types";

// Same costs as the worker (worker/kairos/config.py): fee and slippage per fill
export const FEE_RATE = 0.001;
export const SLIPPAGE = 0.0005;

/** Money put into each trade, and its profit once finished.
 *
 *  The account value moves trade by trade in the order they finish (like the
 *  worker's equity curve), and each trade uses its share (size_pct) of the
 *  account value at that point. Open trades use the value right now. */
export function tradeMoney(trades: Trade[], startUsd: number): Map<string, { invested: number; profit: number | null }> {
  const out = new Map<string, { invested: number; profit: number | null }>();
  const closed = trades
    .filter((t) => t.status === "closed" && t.pnl_pct != null && t.closed_at)
    .sort((a, b) => (a.closed_at as string).localeCompare(b.closed_at as string));
  let value = startUsd;
  for (const t of closed) {
    const invested = value * t.size_pct;
    const profit = invested * (t.pnl_pct as number);
    out.set(t.id, { invested, profit });
    value += profit;
  }
  for (const t of trades) if (!out.has(t.id)) out.set(t.id, { invested: value * t.size_pct, profit: null });
  return out;
}

export interface Step {
  fill: Fill;
  coins: number; // coins bought or sold in this step
  money: number; // money paid (buy) or received (sell), fees included
  profit: number | null; // for a sell: profit of this part, after fees
}

/** Each buy and sell of a trade, in money. */
export function tradeSteps(trade: Trade, invested: number): { steps: Step[]; coins: number; costPerCoin: number } {
  const entry = trade.fills.find((f) => f.kind === "entry");
  // Fill prices already include slippage (none for a "buy at a price" order); fee is per coin bought (frac 1)
  const slip = trade.entry_kind === "limit" ? 0 : SLIPPAGE;
  const costPerCoin = entry ? entry.price + entry.fee : trade.entry * (1 + slip) * (1 + FEE_RATE);
  const total = invested / costPerCoin;
  const steps = trade.fills.map((f) => {
    if (f.kind === "entry") return { fill: f, coins: total, money: invested, profit: null };
    const money = total * (f.frac * f.price - f.fee);
    return { fill: f, coins: total * f.frac, money, profit: money - total * f.frac * costPerCoin };
  });
  return { steps, coins: total, costPerCoin };
}

/** Profit if everything still held were sold at `price` now (fees included). */
export function profitIfSoldNow(trade: Trade, invested: number, price: number): number {
  const { steps, coins } = tradeSteps(trade, invested);
  const sold = steps.filter((s) => s.fill.kind !== "entry");
  const received = sold.reduce((s, x) => s + x.money, 0);
  const left = Math.max(0, 1 - sold.reduce((s, x) => s + x.fill.frac, 0));
  return received + coins * left * price * (1 - SLIPPAGE) * (1 - FEE_RATE) - invested;
}

/** Share of the coins still held (1 = all). */
export function stillHeld(trade: Trade): number {
  return Math.max(0, 1 - trade.fills.filter((f) => f.kind !== "entry").reduce((s, f) => s + f.frac, 0));
}

/** The split the worker uses: Kairos's 30/25/20/15/10 for 5 targets, else equal parts. */
export function sellSplit(n: number, fracs?: number[] | null): number[] {
  if (fracs && fracs.length === n) return fracs;
  return n === 5 ? [0.3, 0.25, 0.2, 0.15, 0.1] : Array<number>(n).fill(1 / n);
}
