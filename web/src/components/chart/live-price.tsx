"use client";

import { CoinIcon } from "@/components/coin-icon";
import { Hint } from "@/components/hint";
import { coin, compactMoney, price } from "@/lib/format";
import type { Currency } from "@/lib/types";
import { useLivePrices } from "@/lib/use-live-prices";

function Placeholder({ className }: { className: string }) {
  return <span className={`inline-block animate-pulse rounded bg-raised align-middle ${className}`} />;
}

/** The price right now, big, like at the top of an exchange app. Live from Binance:
 *  green after the price ticked up, red after it ticked down. */
export default function LivePrice({ symbol, currency, rate }: { symbol: string; currency: Currency; rate: number }) {
  const t = useLivePrices([symbol])[symbol];
  const other: Currency = currency === "USD" ? "IDR" : "USD";
  const big = t?.dir === 1 ? "text-up" : t?.dir === -1 ? "text-down" : "text-foreground";
  const changeTone = !t || t.change === 0 ? "text-muted-foreground" : t.change > 0 ? "text-up" : "text-down";
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex items-center gap-2 text-sm">
          <CoinIcon symbol={symbol} size={20} />
          <span className="font-medium">{coin(symbol)}</span>
          <span className="text-muted-foreground">/ USDT</span>
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <i className="size-1.5 animate-pulse rounded-full bg-up" aria-hidden /> Live
          </span>
        </span>
        <span className={`num text-3xl leading-tight font-semibold tracking-tight transition-colors duration-300 md:text-4xl ${big}`}>
          {t ? price(t.price, currency, rate) : <Placeholder className="h-9 w-44" />}
        </span>
        <span className="num flex flex-wrap items-center gap-x-3 text-sm">
          {t ? (
            <>
              <span className="text-muted-foreground">{price(t.price, other, rate)}</span>
              <span className={changeTone}>
                {t.change > 0 ? "+" : ""}
                {t.change.toFixed(2)}% <span className="font-sans text-xs text-muted-foreground">in 24 hours</span>
              </span>
            </>
          ) : (
            <Placeholder className="h-4 w-48" />
          )}
        </span>
      </div>
      <dl className="num grid grid-cols-[auto_auto] items-baseline gap-x-5 gap-y-1 text-sm">
        <dt className="font-sans text-xs text-muted-foreground">24h high</dt>
        <dd className="text-right">{t?.high != null ? price(t.high, currency, rate) : "…"}</dd>
        <dt className="font-sans text-xs text-muted-foreground">24h low</dt>
        <dd className="text-right">{t?.low != null ? price(t.low, currency, rate) : "…"}</dd>
        <dt className="flex items-center font-sans text-xs text-muted-foreground">
          24h volume <Hint term="volume" />
        </dt>
        <dd className="text-right">{t?.quoteVolume != null ? compactMoney(t.quoteVolume, currency, rate) : "…"}</dd>
      </dl>
    </div>
  );
}
