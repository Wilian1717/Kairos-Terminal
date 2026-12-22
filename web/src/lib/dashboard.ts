// What the dashboard says: things that need you now, and what happened lately.
// Pure functions: the dashboard page builds these lists on the server, the
// browser adds the live price checks (near the stop, near a target).

import type { CheckRow, CheckStats } from "./data";
import { coin, dateTime, pct, price, signedMoney } from "./format";
import type { Account, Currency, NewsBrakeRow, PracticeOrder, Report, Run, Trade, WatchedNews } from "./types";

// Why these numbers:
/** Kairos buys only when its chance of going up is at least this (worker/kairos/config.py CALL_MIN_PROB). */
export const CALL_MIN_UP = 0.55;
/** Warn when the price is this close above your stop loss: about one normal hourly move on big coins. */
export const NEAR_STOP = 0.02;
/** Say "almost there" when the price is this close below your next target. */
export const NEAR_TARGET = 0.01;
/** A sale or target from the last few hours still counts as news on the dashboard. */
export const RECENT_HOURS = 12;
/** Remind you of a waiting order this long before it ends. */
export const ORDER_ENDING_HOURS = 12;
/** Recent activity looks back this far. */
export const ACTIVITY_DAYS = 7;
/** The 4-hour check runs every 4 hours; more than 5 means one was missed. */
const CHECK_LATE_HOURS = 5;
/** Trades are checked every hour; more than 2 means one was missed. */
const TRADES_LATE_HOURS = 2;
/** News that stopped a buy stays on the dashboard this long. */
const BRAKE_HOURS = 8;
/** A news watch warning stays in "Needs your attention" this long (then only in Recent activity). */
export const NEWS_ALERT_HOURS = 12;
/** At most this many news warnings per coin, so one busy story doesn't fill the list. */
const NEWS_PER_COIN = 2;

const HOUR = 3600e3;

export type Tone = "good" | "bad" | "warn" | "info";
type Money = { currency: Currency; rate: number };

export interface Notice {
  key: string;
  tone: Tone;
  text: string;
  href?: string;
}

export interface DashEvent {
  key: string;
  at: string;
  tone: Tone;
  text: string;
  href?: string;
  /** what kind of thing happened, for "Since your last visit" */
  kind: "bought" | "target" | "finished" | "order" | "check" | "brake" | "learned" | "news";
  /** for finished trades: the whole trade's profit after fees */
  profit?: number | null;
  /** routine (a check that said SKIP everywhere): left out of "Since your last visit" */
  quiet?: boolean;
}

const who = (t: Trade) => (t.source === "manual" ? "Your" : "Kairos's");

/** "Good morning" and so on, by the time in Indonesia (WIB). */
export function greeting(now: number): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", hourCycle: "h23" }).format(now));
  return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 18 ? "Good afternoon" : "Good evening";
}

/** Things to look at now that don't need a live price. */
export function staticNotices(o: {
  now: number;
  myOpen: Trade[];
  allTrades: Trade[];
  reports: Report[];
  orders: PracticeOrder[];
  brakes: NewsBrakeRow[];
  alerts: WatchedNews[];
  main: Account | undefined;
  runs: Record<string, Run>;
  m: Money;
}): Notice[] {
  const { now, m } = o;
  const out: Notice[] = [];
  const since = (iso: string | null | undefined) => (iso ? now - new Date(iso).getTime() : Infinity);

  // The worker itself: a missed check matters more than anything below
  const analyze = o.runs.analyze;
  if (analyze?.status === "error") out.push({ key: "run-analyze", tone: "bad", text: "The last 4-hour check stopped with an error. The next one tries again by itself." });
  else if (since(analyze?.started_at) > CHECK_LATE_HOURS * HOUR)
    out.push({ key: "late-analyze", tone: "warn", text: `The 4-hour check looks late: the last one started ${analyze ? dateTime(analyze.started_at) : "never"}.` });
  const paper = o.runs.paper;
  if (paper?.status === "error") out.push({ key: "run-paper", tone: "bad", text: "The last trade check stopped with an error. The next one tries again within the hour." });
  else if (since(paper?.started_at) > TRADES_LATE_HOURS * HOUR)
    out.push({ key: "late-paper", tone: "warn", text: `Trades haven't been checked since ${paper ? dateTime(paper.started_at) : "the start"}. Targets and stops wait for the next check.` });

  // Kairos is resting after losses in a row
  const pausedUntil = o.main?.paused_until;
  if (pausedUntil && new Date(pausedUntil).getTime() > now)
    out.push({ key: "pause", tone: "warn", text: `Kairos is taking a break after losses in a row. It won't buy again until ${dateTime(pausedUntil)}.`, href: "/kairos" });

  // You hold a coin that Kairos now expects to fall
  const bySymbol = new Map(o.reports.map((r) => [r.symbol, r]));
  for (const t of o.myOpen) {
    const r = bySymbol.get(t.symbol);
    if (r?.call === "DUMP" && new Date(r.created_at).getTime() > new Date(t.opened_at).getTime())
      out.push({
        key: `dump-${t.id}`,
        tone: "bad",
        text: `Kairos now says DUMP (likely down) for ${coin(t.symbol)}, which you hold. Check your stop loss.`,
        href: `/trades/${t.id}`,
      });
    if (t.close_requested_at)
      out.push({ key: `selling-${t.id}`, tone: "info", text: `Selling your ${coin(t.symbol)}. The result shows up after the next trade check.`, href: `/trades/${t.id}` });
  }

  // Bad news stopped a buy
  for (const b of o.brakes) {
    if (since(b.created_at) > BRAKE_HOURS * HOUR) break; // newest first
    out.push({
      key: `brake-${b.id}`,
      tone: "warn",
      text: `Big bad news on ${coin(b.symbol)}, so Kairos didn't buy: "${b.headline.title}"`,
      href: `/coin/${b.symbol}`,
    });
  }

  // Big news from the hourly news watch on a coin still held (yours first)
  const perCoin = new Map<string, number>();
  for (const a of o.alerts) {
    if (!a.level || since(a.published_at) > NEWS_ALERT_HOURS * HOUR) continue;
    const held = o.allTrades.filter(
      (t) => t.status === "open" && t.symbol === a.symbol && new Date(t.opened_at).getTime() < new Date(a.published_at).getTime(),
    );
    const t = held.find((x) => x.source === "manual") ?? held[0];
    if (!t || (perCoin.get(a.symbol) ?? 0) >= NEWS_PER_COIN) continue;
    perCoin.set(a.symbol, (perCoin.get(a.symbol) ?? 0) + 1);
    out.push(newsNotice(a, t));
  }

  // A waiting order ends soon
  for (const od of o.orders) {
    if (od.status !== "waiting") continue;
    const left = new Date(od.expires_at).getTime() - now;
    if (left > 0 && left < ORDER_ENDING_HOURS * HOUR)
      out.push({
        key: `order-${od.id}`,
        tone: "info",
        text: `Your ${coin(od.symbol)} order ends ${dateTime(od.expires_at)} if the price doesn't fall to ${price(od.limit_price, m.currency, m.rate)}.`,
        href: "/practice",
      });
  }

  // Targets and stops from the last few hours
  for (const t of o.allTrades) {
    for (const f of t.fills) {
      if (f.kind === "entry" || since(f.time) > RECENT_HOURS * HOUR) continue;
      const tp = /^tp(\d)$/.exec(f.kind);
      const last = t.status === "closed" && f === t.fills[t.fills.length - 1];
      if (tp && !last)
        out.push({
          key: `fill-${t.id}-${f.kind}`,
          tone: "good",
          text: `${who(t)} ${coin(t.symbol)} reached target ${tp[1]}. ${pct(f.frac, 0)} was sold${tp[1] === "1" ? ", and the stop loss moved up to the buy price" : ""}.`,
          href: `/trades/${t.id}`,
        });
      else if (last)
        out.push({
          key: `fill-${t.id}-end`,
          tone: f.kind === "stop" ? "bad" : "good",
          text: `${who(t)} ${coin(t.symbol)} trade finished: ${endWords(t)}.`,
          href: `/trades/${t.id}`,
        });
    }
  }
  return out;
}

const NEWS_WORD = { bad: "Bad news", big: "Big news", good: "Good news" } as const;
const NEWS_TONE: Record<"bad" | "big" | "good", Tone> = { bad: "bad", big: "warn", good: "good" };

function newsNotice(a: WatchedNews, t: Trade): Notice {
  const level = a.level ?? "big";
  const mine = t.source === "manual";
  const tail = !mine
    ? ""
    : level === "bad"
      ? " Kairos never sells for you, so check your stop loss."
      : level === "big"
        ? " Have a look at your trade."
        : "";
  return {
    key: `news-${a.id}`,
    tone: mine ? NEWS_TONE[level] : "info",
    href: `/trades/${t.id}`,
    text: `${NEWS_WORD[level]} on ${coin(a.symbol)}, which ${mine ? "you hold" : "Kairos holds"}: "${a.title}".${tail}`,
  };
}

function endWords(t: Trade): string {
  switch (t.exit_reason) {
    case "stop":
      return "it hit the stop loss";
    case "breakeven":
      return "it came back to the buy price after target 1";
    case "tp5":
      return "it reached the last target";
    case "time":
      return "the 72-hour limit ended it";
    case "manual":
      return "you sold it";
    default:
      return "it closed";
  }
}

/** What happened lately, newest first. */
export function buildEvents(o: {
  now: number;
  trades: Trade[];
  profits: Map<string, { profit: number | null }>;
  orders: PracticeOrder[];
  checks: CheckRow[];
  brakes: NewsBrakeRow[];
  alerts: WatchedNews[];
  modelAt: string | null;
  m: Money;
}): DashEvent[] {
  const { m } = o;
  const from = o.now - ACTIVITY_DAYS * 24 * HOUR;
  const recent = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() >= from;
  const out: DashEvent[] = [];

  for (const t of o.trades) {
    t.fills.forEach((f, i) => {
      if (!recent(f.time)) return;
      const href = `/trades/${t.id}`;
      const name = coin(t.symbol);
      const last = t.status === "closed" && i === t.fills.length - 1;
      if (f.kind === "entry") {
        out.push({
          key: `${t.id}-entry`,
          at: f.time,
          tone: "info",
          kind: "bought",
          href,
          text:
            t.source === "manual"
              ? t.entry_kind === "limit"
                ? `Your order was reached: bought ${name} at ${price(t.entry, m.currency, m.rate)}`
                : `You bought ${name} at ${price(t.entry, m.currency, m.rate)}`
              : `Kairos bought ${name} at ${price(t.entry, m.currency, m.rate)}, because its check said PUMP`,
        });
      } else if (last) {
        const profit = o.profits.get(t.id)?.profit ?? null;
        out.push({
          key: `${t.id}-end`,
          at: f.time,
          tone: profit != null && profit > 0 ? "good" : "bad",
          kind: "finished",
          profit,
          href,
          text: `${who(t)} ${name} trade finished, ${endWords(t)}${profit != null ? `: ${signedMoney(profit, m.currency, m.rate)}` : ""}`,
        });
      } else {
        const tp = /^tp(\d)$/.exec(f.kind);
        out.push({
          key: `${t.id}-${f.kind}`,
          at: f.time,
          tone: "good",
          kind: "target",
          href,
          text: `${who(t)} ${name} reached target ${tp ? tp[1] : ""}: sold ${pct(f.frac, 0)}`,
        });
      }
    });
  }

  for (const od of o.orders) {
    if (od.status === "expired" && recent(od.expires_at))
      out.push({
        key: `order-${od.id}`,
        at: od.expires_at,
        tone: "info",
        kind: "order",
        href: "/practice",
        text: `Your ${coin(od.symbol)} order ended without a buy: the price never fell to ${price(od.limit_price, m.currency, m.rate)}`,
      });
  }

  // One line per regular check (all coins of the same 4-hour bar)
  const groups = new Map<string, Map<string, CheckRow>>();
  for (const c of o.checks) {
    if (!recent(c.created_at)) continue;
    const g = groups.get(c.candle_time) ?? new Map<string, CheckRow>();
    if (!g.has(c.symbol)) g.set(c.symbol, c); // the same coin twice: keep one
    groups.set(c.candle_time, g);
  }
  for (const [bar, g] of groups) {
    const rows = [...g.values()].filter((r) => !r.low_liquidity);
    if (!rows.length) continue;
    const at = rows.reduce((a, r) => (r.created_at > a ? r.created_at : a), rows[0].created_at);
    const pumps = rows.filter((r) => r.call === "PUMP").map((r) => coin(r.symbol));
    const dumps = rows.filter((r) => r.call === "DUMP").map((r) => coin(r.symbol));
    const skips = rows.length - pumps.length - dumps.length;
    const parts = [
      pumps.length && `PUMP on ${pumps.join(", ")}`,
      dumps.length && `DUMP on ${dumps.join(", ")}`,
      skips && (skips === rows.length ? "all SKIP" : `${skips} SKIP`),
    ].filter(Boolean);
    out.push({
      key: `check-${bar}`,
      at,
      tone: pumps.length ? "good" : dumps.length ? "bad" : "info",
      kind: "check",
      quiet: !pumps.length && !dumps.length,
      href: pumps.length === 1 ? `/coin/${pumps[0]}USDT` : undefined,
      text: `Kairos checked ${rows.length} ${rows.length === 1 ? "coin" : "coins"}: ${parts.join(", ")}`,
    });
  }

  for (const b of o.brakes) {
    if (!recent(b.created_at)) continue;
    out.push({
      key: `brake-${b.id}`,
      at: b.created_at,
      tone: "warn",
      kind: "brake",
      href: `/coin/${b.symbol}`,
      text: `Bad news stopped a buy of ${coin(b.symbol)}: "${b.headline.title}"`,
    });
  }

  for (const a of o.alerts) {
    if (!a.level || !recent(a.published_at)) continue;
    const t = o.trades.find((x) => x.symbol === a.symbol && x.status === "open");
    out.push({
      key: `news-${a.id}`,
      at: a.published_at,
      tone: NEWS_TONE[a.level],
      kind: "news",
      href: t ? `/trades/${t.id}` : `/coin/${a.symbol}`,
      text: `News watch, ${NEWS_WORD[a.level].toLowerCase()} on ${coin(a.symbol)}: "${a.title}"`,
    });
  }

  if (recent(o.modelAt))
    out.push({
      key: `model-${o.modelAt}`,
      at: o.modelAt as string,
      tone: "info",
      kind: "learned",
      href: "/kairos/tests",
      text: "Kairos re-learned from the newest prices (it does this once a week)",
    });

  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
}

/** Why Kairos has no trades yet, in plain words (for empty screens). */
export function waitingWords(s: CheckStats): string {
  if (!s.total) return "Kairos hasn't run a regular check yet. The first one comes at the next 4-hour mark.";
  const best = s.bestUp != null ? ` The highest chance of going up it saw was ${pct(s.bestUp, 0)}, and it only buys at ${pct(CALL_MIN_UP, 0)} or more.` : "";
  if (s.pump) return `Kairos has checked your coins ${s.total} times and said PUMP ${s.pump} ${s.pump === 1 ? "time" : "times"}.`;
  return `Kairos has checked your coins ${s.total} times, and none looked clear enough to buy.${best} Waiting is part of the plan: no trade beats a bad trade.`;
}
