"use client";

import Link from "next/link";

import CancelOrderButton from "@/components/cancel-order-button";
import { CoinIcon } from "@/components/coin-icon";
import { coin, dateTime, duration, money, price } from "@/lib/format";
import type { Currency, PracticeOrder } from "@/lib/types";
import { useLivePrices, type Tick } from "@/lib/use-live-prices";

function OrderCard({ o, tick, currency, rate, renderedAt }: { o: PracticeOrder; tick: Tick | undefined; currency: Currency; rate: number; renderedAt: string }) {
  const now = tick?.price ?? null;
  const fall = now != null ? (1 - o.limit_price / now) * 100 : null;
  const show = (usd: number) => price(usd, currency, rate);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/practice/new?s=${o.symbol}`} className="flex items-center gap-2.5 hover:text-gold">
          <CoinIcon symbol={o.symbol} size={32} />
          <span className="flex flex-col">
            <span className="font-medium">{coin(o.symbol)}</span>
            <span className="num text-xs text-muted-foreground">Placed {dateTime(o.placed_at)}</span>
          </span>
        </Link>
        <span className="rounded-md bg-gold/10 px-2 py-0.5 text-xs text-gold">Waiting</span>
      </div>

      <dl className="num grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="font-sans text-muted-foreground">Buy at</dt>
        <dd className="text-right font-medium">{show(o.limit_price)}</dd>
        <dt className="font-sans text-muted-foreground">Price now</dt>
        <dd className="text-right">
          {now == null ? "…" : show(now)}{" "}
          {fall != null && (
            <span className="text-xs text-muted-foreground">{fall > 0 ? `must fall ${fall.toFixed(1)}%` : "reached"}</span>
          )}
        </dd>
        <dt className="font-sans text-muted-foreground">Money set aside</dt>
        <dd className="text-right">{money(o.amount_usd, currency, rate)}</dd>
        <dt className="font-sans text-down">Stop loss</dt>
        <dd className="text-right">{show(o.stop)}</dd>
        <dt className="font-sans text-up">Targets</dt>
        <dd className="text-right text-xs">{o.tps.map(show).join(", ")}</dd>
      </dl>

      <p className="text-xs text-muted-foreground">
        Ends {dateTime(o.expires_at)} ({duration(renderedAt, o.expires_at)} left).{" "}
        {o.checked_until ? `Price checked up to ${dateTime(o.checked_until)}.` : "Not checked yet: the hourly check looks at every minute since you placed it."}
      </p>

      <div className="flex justify-end border-t border-border pt-3">
        <CancelOrderButton id={o.id} />
      </div>
    </div>
  );
}

/** Your waiting "buy at a price" orders, with live prices. */
export default function WaitingOrders({
  orders,
  currency,
  rate,
  renderedAt,
}: {
  orders: PracticeOrder[];
  currency: Currency;
  rate: number;
  renderedAt: string;
}) {
  const ticks = useLivePrices(orders.map((o) => o.symbol));
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {orders.map((o) => (
        <OrderCard key={o.id} o={o} tick={ticks[o.symbol]} currency={currency} rate={rate} renderedAt={renderedAt} />
      ))}
    </div>
  );
}
