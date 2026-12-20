// When Kairos checks a coin, and whether its last check is out of date.
// Kairos reads 4-hour bars, so its answer can only change when one closes
// (00:00, 04:00, ... UTC = 07:00, 11:00, ... WIB). The regular check of your
// favorites runs 7 minutes after each close (the worker's cron "7 */4 * * *").
// Pure functions: used on the server pages and in the browser.

import { planAt, type SimplePlan } from "./kairos-rules";
import type { Report } from "./types";

const HOUR = 3600e3;
const CHECK_DELAY_MIN = 7;
/** After a close, wait this long for the regular check before checking a favorite yourself. */
const REGULAR_CHECK_GRACE_MIN = 25;

/** The coins Kairos learned from (worker/kairos/config.py COIN_IDS). Calls on other coins are less tested. */
export const LEARNED_FROM = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"];

export function intervalHours(interval: string | null | undefined): number {
  return interval === "1h" ? 1 : interval === "1d" ? 24 : 4;
}

/** Start time of the newest bar that has closed. */
export function lastClosedBarStart(now: number, hours = 4): number {
  const step = hours * HOUR;
  return Math.floor(now / step) * step - step;
}

/** When the next regular check of favorites runs. */
export function nextRegularCheck(now: number, hours = 4): number {
  const step = hours * HOUR;
  const at = Math.floor(now / step) * step + CHECK_DELAY_MIN * 60e3;
  return at > now ? at : at + step;
}

export interface CheckState {
  /** true when a newer check could say something different */
  stale: boolean;
  /** why, in plain words */
  reason: string | null;
  /** when the page may start a check by itself (ms); favorites first wait for the regular check */
  autoAt: number;
  /** one automatic check per coin and bar */
  guardKey: string;
  /** next regular check, for favorites */
  nextCheck: number | null;
}

type CheckFields = Pick<Report, "candle_time" | "interval" | "plan" | "low_liquidity">;

/** Is this check out of date? Same rule on the page and in the API route. */
export function isStale(r: CheckFields | null, now: number): boolean {
  if (!r) return true;
  if (!r.low_liquidity && !r.plan) return true; // from before suggestions existed
  return new Date(r.candle_time).getTime() < lastClosedBarStart(now, intervalHours(r.interval));
}

export function checkState(r: Report | null, symbol: string, now: number, starred: boolean): CheckState {
  const hours = intervalHours(r?.interval);
  const barStart = lastClosedBarStart(now, hours);
  const stale = isStale(r, now);
  const byBar = !!r && new Date(r.candle_time).getTime() < barStart && (r.low_liquidity || !!r.plan);
  // A favorite with only a new bar missing: its regular check is due a few minutes after the close
  const closeAt = barStart + hours * HOUR;
  const autoAt = starred && byBar ? Math.max(now, closeAt + REGULAR_CHECK_GRACE_MIN * 60e3) : now;
  return {
    stale,
    reason: !stale
      ? null
      : !r
        ? "Kairos hasn't checked this coin yet."
        : !byBar
          ? "This check is from before Kairos saved its plan for every coin."
          : "A new 4-hour bar has closed since this check, so the answer may have changed.",
    autoAt,
    guardKey: `${symbol}:${barStart}`,
    nextCheck: starred ? nextRegularCheck(now, hours) : null,
  };
}

/** The plan saved with a check (older checks only had one on PUMP calls). */
export function storedPlan(r: Report | null): SimplePlan | null {
  if (!r) return null;
  if (r.plan) return { stop: r.plan.stop, tps: r.plan.tps };
  return r.call === "PUMP" && r.stop_loss != null ? { stop: r.stop_loss, tps: r.tps.map((t) => t.price) } : null;
}

/** Kairos's stop loss and targets for a buy at `buy`.
 *  At the check's own price it is the check's plan. At another price, Kairos's
 *  rules are applied again with the swing lows and levels saved by the check
 *  (not a new check). Older checks without those: the saved plan, if it still fits. */
export function kairosPlanFor(r: Report | null, buy: number): { plan: SimplePlan; replanned: boolean } | null {
  const saved = storedPlan(r);
  if (!r || !saved || !(buy > 0)) return null;
  const p = r.plan;
  if (p && p.entry != null && p.atr != null && p.swing_lows && p.levels && p.rules) {
    if (Math.abs(buy / p.entry - 1) < 1e-9) return { plan: saved, replanned: false };
    const plan = planAt({ entry: p.entry, atr: p.atr, swing_lows: p.swing_lows, levels: p.levels, rules: p.rules }, buy);
    return plan ? { plan, replanned: true } : null;
  }
  if (!(saved.stop < buy)) return null;
  const tps = saved.tps.filter((x) => x > buy);
  return tps.length ? { plan: { stop: saved.stop, tps }, replanned: false } : null;
}

export interface BigMove {
  kind: "below_stop" | "past_target" | "moved";
  text: string;
}

/** Has the price moved so far since the check that its plan no longer fits? */
export function bigMove(r: Report | null, price: number): BigMove | null {
  if (!r || !(price > 0)) return null;
  const saved = storedPlan(r);
  const entry = r.plan?.entry ?? r.entry;
  const atr = r.plan?.atr ?? r.atr;
  if (saved && price < saved.stop)
    return { kind: "below_stop", text: "The price has fallen below the stop loss Kairos picked at its check." };
  if (saved && saved.tps.length && price > saved.tps[0])
    return { kind: "past_target", text: "The price has already gone past target 1 from Kairos's check." };
  if (entry && atr && Math.abs(price - entry) > atr) {
    const move = (price / entry - 1) * 100;
    return {
      kind: "moved",
      text: `The price moved ${move > 0 ? "+" : ""}${move.toFixed(1)}% since Kairos's check, more than a normal 4-hour move.`,
    };
  }
  return null;
}
