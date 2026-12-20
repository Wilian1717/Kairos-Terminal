"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { CoinIcon } from "@/components/coin-icon";
import SellButton from "@/components/sell-button";
import { buttonVariants } from "@/components/ui/button";
import { coin, dateTime, money, price, signedMoney } from "@/lib/format";
import { profitIfSoldNow } from "@/lib/trade-math";
import type { Currency, Trade } from "@/lib/types";
import { useLivePrices, type Tick } from "@/lib/use-live-prices";

const away = (target: number, now: number) => {
  const v = (target / now - 1) * 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
};

/** Where the price is now, between the stop loss (left) and the last target (right). */
function PriceBar({ trade, now }: { trade: Trade; now: number | null }) {
  const lo = Math.min(trade.stop, now ?? trade.stop);
  const hi = Math.max(trade.tps[trade.tps.length - 1] ?? trade.entry, now ?? 0);
  const at = (p: number) => `${Math.min(100, Math.max(0, ((p - lo) / (hi - lo || 1)) * 100))}%`;
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-2 rounded-full bg-gradient-to-r from-down/40 via-raised to-up/40" aria-hidden>
        <span className="absolute top-1/2 h-3.5 w-0.5 -translate-y-1/2 bg-entry" style={{ left: at(trade.entry) }} title="Buy price" />
        {trade.tps.map((tp, i) => (
          <span
            key={i}
            className={`absolute top-1/2 h-2.5 w-0.5 -translate-y-1/2 ${trade.tp_hits[i] ? "bg-up" : "bg-up/50"}`}
            style={{ left: at(tp) }}
          />
        ))}
        {now != null && (
          <span
            className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground"
            style={{ left: at(now) }}
            title="Price now"
          />
        )}
      </div>
      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>Stop loss</span>
        <span>Last target</span>
      </div>
    </div>
  );
}

function Card({
  trade,
  invested,
  tick,
  currency,
  rate,
  canSell,
  link,
}: {
  trade: Trade;
  invested: number;
  tick: Tick | undefined;
  currency: Currency;
  rate: number;
  canSell: boolean;
  link: boolean;
}) {
  const now = tick?.price ?? null;
  const pnl = now != null ? profitIfSoldNow(trade, invested, now) : null;
  const next = trade.tps.findIndex((_, i) => !trade.tp_hits[i]);
  const stopNow = trade.tp_hits[0] ? Math.max(trade.stop, trade.entry) : trade.stop;
  const href = `/trades/${trade.id}`;
  const name = (
    <>
      <CoinIcon symbol={trade.symbol} size={32} />
      <span className="flex flex-col">
        <span className="font-medium">{coin(trade.symbol)}</span>
        <span className="num text-xs text-muted-foreground">Bought {dateTime(trade.opened_at)}</span>
      </span>
    </>
  );
  return (
    <div className={`relative flex flex-col gap-3 rounded-xl border border-border bg-card p-4 ${link ? "transition-colors hover:border-gold/40" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        {link ? (
          // The whole card opens the trade's page (the link covers the card; the buttons sit above it)
          <Link href={href} className="flex items-center gap-2.5 after:absolute after:inset-0 after:rounded-xl hover:text-gold">
            {name}
          </Link>
        ) : (
          <span className="flex items-center gap-2.5">{name}</span>
        )}
        <span className="flex flex-col items-end">
          <span className={`num text-lg font-medium ${pnl == null ? "" : pnl >= 0 ? "text-up" : "text-down"}`}>
            {pnl == null ? "…" : signedMoney(pnl, currency, rate)}
          </span>
          <span className="text-[11px] text-muted-foreground">if sold now, after fees</span>
        </span>
      </div>

      {/* The price right now, big, like an exchange app: green after it ticked up, red after it ticked down */}
      <div className="flex items-end justify-between gap-3 rounded-lg bg-raised/50 px-3 py-2">
        <div className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <i className="size-1.5 animate-pulse rounded-full bg-up" aria-hidden /> Live price
          </span>
          <span
            className={`num text-2xl leading-tight font-semibold tracking-tight transition-colors duration-300 ${
              tick?.dir === 1 ? "text-up" : tick?.dir === -1 ? "text-down" : "text-foreground"
            }`}
          >
            {now == null ? <span className="inline-block h-7 w-32 animate-pulse rounded bg-raised align-middle" /> : price(now, currency, rate)}
          </span>
        </div>
        {tick && (
          <span className={`num shrink-0 text-sm ${tick.change > 0 ? "text-up" : tick.change < 0 ? "text-down" : "text-muted-foreground"}`}>
            {tick.change > 0 ? "+" : ""}
            {tick.change.toFixed(2)}% <span className="font-sans text-xs text-muted-foreground">in 24 hours</span>
          </span>
        )}
      </div>

      <dl className="num grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="font-sans text-muted-foreground">Money in</dt>
        <dd className="text-right">{money(invested, currency, rate)}</dd>
        <dt className="font-sans text-muted-foreground">Bought at</dt>
        <dd className="text-right">{price(trade.entry, currency, rate)}</dd>
        <dt className="font-sans text-down">Stop loss{trade.tp_hits[0] ? " (moved to buy price)" : ""}</dt>
        <dd className="text-right">
          {price(stopNow, currency, rate)} {now != null && <span className="text-xs text-muted-foreground">{away(stopNow, now)}</span>}
        </dd>
        <dt className="font-sans text-up">{next >= 0 ? `Next: target ${next + 1}` : "All targets reached"}</dt>
        <dd className="text-right">
          {next >= 0 ? price(trade.tps[next], currency, rate) : ""}{" "}
          {next >= 0 && now != null && <span className="text-xs text-muted-foreground">{away(trade.tps[next], now)}</span>}
        </dd>
      </dl>

      <PriceBar trade={trade} now={now} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <span className="text-xs text-muted-foreground">
          {trade.tp_hits.slice(0, trade.tps.length).filter(Boolean).length} of {trade.tps.length} targets reached
        </span>
        <span className="relative z-10 flex flex-wrap items-center justify-end gap-2">
          {link && (
            <Link href={href} className={buttonVariants({ variant: "outline", size: "sm" })} title="The chart, this trade and Kairos's check">
              Trade screen <ChevronRight className="size-3.5" aria-hidden />
            </Link>
          )}
          {canSell && <SellButton id={trade.id} requested={!!trade.close_requested_at} />}
        </span>
      </div>
    </div>
  );
}

/** Open practice trades with live prices. Profit "if sold now" includes the
 *  sell fee and slippage, like a real sale would.
 *  `single`: one card filling a narrow column, on the trade's own page (no link to itself). */
export default function OpenTradesLive({
  trades,
  invested,
  currency,
  rate,
  canSell,
  single = false,
}: {
  trades: Trade[];
  invested: Record<string, number>;
  currency: Currency;
  rate: number;
  canSell: boolean;
  single?: boolean;
}) {
  const ticks = useLivePrices(trades.map((t) => t.symbol));
  return (
    <div className={single ? "flex flex-col gap-3" : "grid gap-3 md:grid-cols-2 xl:grid-cols-3"}>
      {trades.map((t) => (
        <Card
          key={t.id}
          trade={t}
          invested={invested[t.id] ?? 0}
          tick={ticks[t.symbol]}
          currency={currency}
          rate={rate}
          canSell={canSell}
          link={!single}
        />
      ))}
    </div>
  );
}
