import Link from "next/link";
import type { ReactNode } from "react";

import { CoinIcon } from "@/components/coin-icon";
import { coin, coins, dateTime, duration, money, pct, price, signedMoney, signedPct } from "@/lib/format";
import { sellSplit, tradeSteps } from "@/lib/trade-math";
import type { Currency, Trade } from "@/lib/types";

// Plain stories for practice trades: what was bought, what was sold when, and
// how much money each step made or lost. Used for Kairos's trades and yours.

type Money = { currency: Currency; rate: number };

const fromBuy = (p: number, entry: number) => {
  const v = (p / entry - 1) * 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
};

/** Won / Lost / Even / Open label. */
export function ResultPill({ trade, profit }: { trade: Trade; profit: number | null }) {
  if (trade.status === "open") {
    return <span className="rounded-md bg-entry/10 px-2 py-0.5 text-xs text-entry">{trade.close_requested_at ? "Selling" : "Open"}</span>;
  }
  const p = profit ?? 0;
  const even = Math.abs(trade.pnl_pct ?? 0) < 0.0005;
  return (
    <span className={`rounded-md px-2 py-0.5 text-xs ${even ? "bg-raised text-muted-foreground" : p > 0 ? "bg-up/10 text-up" : "bg-down/10 text-down"}`}>
      {even ? "About even" : p > 0 ? "Won" : "Lost"}
    </span>
  );
}

/** The plan a trade started with: stop loss and targets, with how much is sold at each. */
export function PlanLine({ trade, m }: { trade: Trade; m: Money }) {
  const split = sellSplit(trade.tps.length, trade.tp_fracs);
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span>
        <span className="text-down">Stop loss</span> {price(trade.stop, m.currency, m.rate)}{" "}
        <span className="num text-xs text-muted-foreground">({fromBuy(trade.stop, trade.entry)})</span>
      </span>
      <span className="flex flex-wrap gap-x-4 gap-y-1">
        {trade.tps.map((tp, i) => (
          <span key={i}>
            <span className={trade.tp_hits[i] ? "text-up" : "text-muted-foreground"}>
              {trade.tp_hits[i] ? "✓ " : ""}Target {i + 1}
            </span>{" "}
            {price(tp, m.currency, m.rate)}{" "}
            <span className="num text-xs text-muted-foreground">
              ({fromBuy(tp, trade.entry)}, sells {pct(split[i], 0)})
            </span>
          </span>
        ))}
      </span>
    </div>
  );
}

function stepText(kind: string, n: number, hasMore: boolean, who: string, limit: boolean): { title: string; note?: string } {
  if (kind.startsWith("tp")) {
    return {
      title: `Target ${kind.slice(2)} reached`,
      note: kind === "tp1" && hasMore ? "The stop loss moved up to the buy price, so the rest can't lose money now (except fees)." : undefined,
    };
  }
  switch (kind) {
    case "stop":
      return { title: "Stop loss hit", note: `The price fell to the stop loss, so ${who} sold everything left.` };
    case "breakeven":
      return { title: "Back to the buy price", note: "After target 1 the price came back down, so the rest was sold at about the buy price." };
    case "time":
      return { title: "3-day limit", note: "Three days passed, so whatever was left was sold." };
    case "manual":
      return { title: "You pressed Sell now", note: "Everything left was sold at the price of that minute." };
    default:
      return n === 0 && limit
        ? { title: "Your price was reached", note: "Bought at your price, so there was no slippage. The exchange fee still applies." }
        : { title: n === 0 ? "Bought" : "Sold" };
  }
}

/** Every buy and sell of one trade, as a timeline. `order`: the "buy at a price" order it came from. */
export function TradeTimeline({
  trade,
  invested,
  m,
  live,
  order,
}: {
  trade: Trade;
  invested: number;
  m: Money;
  live?: ReactNode;
  order?: { placed_at: string; limit_price: number } | null;
}) {
  const { steps } = tradeSteps(trade, invested);
  const name = coin(trade.symbol);
  const who = trade.source === "manual" ? "you" : "Kairos";
  const dot: Record<string, string> = { entry: "bg-entry", stop: "bg-down", breakeven: "bg-muted-foreground", time: "bg-muted-foreground", manual: "bg-gold" };
  const total = steps.filter((s) => s.profit != null).reduce((a, s) => a + (s.profit as number), 0);

  return (
    <ol className="relative flex flex-col gap-4 border-l border-border pl-5">
      {order && (
        <li className="relative">
          <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-gold ring-4 ring-card" />
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-sm font-medium">You placed an order</span>
            <span className="num text-xs text-muted-foreground">{dateTime(order.placed_at)}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Buy {name} when the price falls to <span className="num text-foreground">{price(order.limit_price, m.currency, m.rate)}</span>.
          </p>
        </li>
      )}
      {steps.map((s, i) => {
        const t = stepText(s.fill.kind, i, trade.tps.length > 1, who, trade.entry_kind === "limit");
        return (
          <li key={i} className="relative">
            <span className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-card ${dot[s.fill.kind] ?? "bg-up"}`} />
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-sm font-medium">{t.title}</span>
              <span className="num text-xs text-muted-foreground">{dateTime(s.fill.time)}</span>
            </div>
            {s.fill.kind === "entry" ? (
              <p className="text-sm text-muted-foreground">
                {who === "you" ? "You bought" : "Kairos bought"} <span className="num text-foreground">{coins(s.coins)} {name}</span> at{" "}
                <span className="num text-foreground">{price(s.fill.price, m.currency, m.rate)}</span> for{" "}
                <span className="num text-foreground">{money(s.money, m.currency, m.rate)}</span>, fee included.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Sold {pct(s.fill.frac, 0)} (<span className="num">{coins(s.coins)} {name}</span>) at{" "}
                <span className="num text-foreground">{price(s.fill.price, m.currency, m.rate)}</span> for{" "}
                <span className="num text-foreground">{money(s.money, m.currency, m.rate)}</span>:{" "}
                <span className={`num ${(s.profit ?? 0) >= 0 ? "text-up" : "text-down"}`}>{signedMoney(s.profit, m.currency, m.rate)}</span>
              </p>
            )}
            {t.note && <p className="mt-0.5 text-xs text-muted-foreground">{t.note}</p>}
          </li>
        );
      })}
      {trade.status === "open" ? (
        <li className="relative">
          <span className="absolute top-1.5 -left-[25px] size-2.5 animate-pulse rounded-full bg-entry ring-4 ring-card" />
          <span className="text-sm font-medium">{trade.close_requested_at ? "Selling now" : "Still open"}</span>
          <p className="text-sm text-muted-foreground">
            {trade.close_requested_at
              ? `You pressed Sell now at ${dateTime(trade.close_requested_at)}. It is sold at that minute's price; the result shows up within the hour.`
              : `Checked every hour.${trade.time_limit_hours == null ? " No time limit." : ` Sold at the latest ${trade.time_limit_hours / 24} days after buying.`}`}
          </p>
          {live}
        </li>
      ) : (
        <li className="relative">
          <span className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-card ${total >= 0 ? "bg-up" : "bg-down"}`} />
          <span className="text-sm font-medium">Result</span>
          <p className="text-sm">
            <span className={`num font-medium ${total >= 0 ? "text-up" : "text-down"}`}>{signedMoney(total, m.currency, m.rate)}</span>{" "}
            <span className="num text-muted-foreground">({signedPct(trade.pnl_pct)})</span> after fees
            {trade.closed_at && <span className="text-muted-foreground"> · held {duration(trade.opened_at, trade.closed_at)}</span>}
          </p>
        </li>
      )}
    </ol>
  );
}

/** One finished trade as a row that opens up to show its timeline. */
export function TradeRow({
  trade,
  invested,
  profit,
  m,
  extra,
}: {
  trade: Trade;
  invested: number;
  profit: number | null;
  m: Money;
  extra?: ReactNode;
}) {
  const hits = trade.tp_hits.slice(0, trade.tps.length).filter(Boolean).length;
  return (
    <details className="group rounded-lg border border-border bg-card open:bg-raised/30">
      <summary className="grid cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] [&::-webkit-details-marker]:hidden">
        <CoinIcon symbol={trade.symbol} size={28} />
        <div className="flex min-w-0 flex-col">
          <span className="flex items-center gap-2 text-sm font-medium">
            {coin(trade.symbol)} <ResultPill trade={trade} profit={profit} />
          </span>
          <span className="num truncate text-xs text-muted-foreground">
            {dateTime(trade.opened_at)}
            {trade.closed_at && ` → ${dateTime(trade.closed_at)} (${duration(trade.opened_at, trade.closed_at)})`}
          </span>
        </div>
        <span className="hidden text-xs text-muted-foreground sm:block">
          {hits} of {trade.tps.length} targets · {money(invested, m.currency, m.rate)} in
        </span>
        <span className="flex flex-col items-end">
          <span className={`num text-sm font-medium ${profit == null ? "" : profit >= 0 ? "text-up" : "text-down"}`}>
            {profit == null ? "Open" : signedMoney(profit, m.currency, m.rate)}
          </span>
          <span className="num text-xs text-muted-foreground">{trade.status === "closed" ? signedPct(trade.pnl_pct) : ""}</span>
        </span>
      </summary>
      <div className="flex flex-col gap-4 border-t border-border px-4 py-4">
        <PlanLine trade={trade} m={m} />
        {extra}
        <TradeTimeline trade={trade} invested={invested} m={m} />
        <Link href={`/trades/${trade.id}`} className="self-start text-xs text-gold hover:underline">
          Open the full page with the chart and the reasons
        </Link>
      </div>
    </details>
  );
}

/** Per-coin totals: how each coin went. Click a coin to see only its trades. */
export function CoinSummary({
  trades,
  money: moneyMap,
  m,
  hrefFor,
  active,
}: {
  trades: Trade[];
  money: Map<string, { invested: number; profit: number | null }>;
  m: Money;
  hrefFor: (symbol: string | null) => string;
  active: string | null;
}) {
  const by = new Map<string, { n: number; won: number; lost: number; open: number; profit: number; last: string }>();
  for (const t of trades) {
    const r = by.get(t.symbol) ?? { n: 0, won: 0, lost: 0, open: 0, profit: 0, last: t.opened_at };
    const p = moneyMap.get(t.id)?.profit;
    if (t.status === "open") r.open++;
    else {
      r.n++;
      if ((p ?? 0) > 0) r.won++;
      else r.lost++;
      r.profit += p ?? 0;
    }
    if (t.opened_at > r.last) r.last = t.opened_at;
    by.set(t.symbol, r);
  }
  const rows = [...by.entries()].sort((a, b) => b[1].last.localeCompare(a[1].last));
  if (!rows.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="num w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="pb-2 font-normal">Coin</th>
            <th className="pb-2 text-right font-normal">Finished</th>
            <th className="pb-2 text-right font-normal">Won</th>
            <th className="pb-2 text-right font-normal">Lost</th>
            <th className="pb-2 text-right font-normal">Open now</th>
            <th className="pb-2 text-right font-normal">Profit or loss</th>
            <th className="pb-2 text-right font-normal">Last trade</th>
          </tr>
        </thead>
        <tbody className="[&_td]:py-2">
          {rows.map(([s, r]) => (
            <tr key={s} className={`border-t border-border ${active === s ? "bg-raised/50" : ""}`}>
              <td className="font-sans">
                <Link href={hrefFor(active === s ? null : s)} className="flex items-center gap-2 hover:text-gold">
                  <CoinIcon symbol={s} size={20} />
                  {coin(s)}
                </Link>
              </td>
              <td className="text-right">{r.n}</td>
              <td className="text-right text-up">{r.won}</td>
              <td className="text-right text-down">{r.lost}</td>
              <td className="text-right">{r.open}</td>
              <td className={`text-right ${r.profit > 0 ? "text-up" : r.profit < 0 ? "text-down" : ""}`}>{signedMoney(r.profit, m.currency, m.rate)}</td>
              <td className="text-right text-muted-foreground">{dateTime(r.last)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">Click a coin to see only its trades.</p>
    </div>
  );
}
