"use client";

import { Plus, X } from "lucide-react";
import { useActionState } from "react";

import { openManualTrade, placeOrder } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { money, pct, price, smallPct } from "@/lib/format";
import type { SimplePlan } from "@/lib/kairos-rules";
import { sellSplit } from "@/lib/trade-math";
import type { Currency } from "@/lib/types";

export interface TradeValues {
  /** now: buy at the price of this moment. limit: wait until the price falls to your price. */
  mode: "now" | "limit";
  amount: string;
  limit: string;
  days: "1" | "3" | "7";
  stop: string;
  tps: string[];
}

/** A price as a plain input value in the chosen currency (no thousands commas). */
export function toInput(usd: number, currency: Currency, rate: number): string {
  if (currency === "IDR") {
    const idr = usd * rate;
    return String(Number(idr.toFixed(idr >= 100 ? 0 : idr >= 1 ? 2 : 4)));
  }
  const a = Math.abs(usd);
  return String(Number(usd.toFixed(a >= 10 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 4 : 6)));
}

/** An input value back to USD. NaN when empty or not a number. */
export function fromInput(s: string, currency: Currency, rate: number): number {
  const v = Number(s.replace(/[, ]/g, ""));
  return Number.isFinite(v) && s.trim() !== "" ? (currency === "IDR" ? v / rate : v) : NaN;
}

const fromBuy = (p: number, buy: number) => {
  const v = (p / buy - 1) * 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
};

const DAYS: { v: TradeValues["days"]; label: string }[] = [
  { v: "1", label: "1 day" },
  { v: "3", label: "3 days" },
  { v: "7", label: "7 days" },
];

/** The buy form. Its values live in the Trade page, so the chart and Kairos's
 *  box can follow what you type. Everything here is a preview: the server
 *  checks it all again. */
export default function ManualTradeForm({
  symbol,
  currency,
  rate,
  nowUsd,
  valueUsd,
  freeUsd,
  values,
  onChange,
  kairos,
  following,
}: {
  symbol: string;
  currency: Currency;
  rate: number;
  /** live price */
  nowUsd: number | null;
  valueUsd: number;
  freeUsd: number;
  values: TradeValues;
  onChange: (patch: Partial<TradeValues>) => void;
  /** Kairos's stop loss and targets for your buy price, if it has them */
  kairos: SimplePlan | null;
  /** true while the stop loss and targets are still Kairos's plan */
  following: boolean;
}) {
  const [buyState, buyAction, buyPending] = useActionState(openManualTrade, null);
  const [orderState, orderAction, orderPending] = useActionState(placeOrder, null);
  const limitMode = values.mode === "limit";
  const state = limitMode ? orderState : buyState;
  const pending = buyPending || orderPending;

  const usd = (s: string) => fromInput(s, currency, rate);
  const amountUsd = usd(values.amount);
  const limitUsd = usd(values.limit);
  const stopUsd = usd(values.stop);
  const tpUsd = values.tps.map(usd);
  const buy = limitMode ? limitUsd : (nowUsd ?? NaN);
  const split = sellSplit(values.tps.length);
  const unit = currency === "IDR" ? "Rp" : "$";
  const buyWords = limitMode ? "your price" : "the price now";

  const limitOk = !limitMode || (limitUsd > 0 && nowUsd != null && limitUsd < nowUsd);
  const stopOk = buy > 0 && stopUsd > 0 && stopUsd < buy;
  const tpsOk = buy > 0 && tpUsd.every((t, i) => t > buy && (i === 0 || t > tpUsd[i - 1]));
  const lossUsd = stopOk && amountUsd > 0 ? amountUsd * (1 - stopUsd / buy) : null;
  const gainUsd = tpsOk && amountUsd > 0 ? amountUsd * tpUsd.reduce((s, t, i) => s + split[i] * (t / buy - 1), 0) : null;
  const lossShare = lossUsd != null ? lossUsd / valueUsd : null;
  const kairosHint = (p: number | undefined) =>
    p == null ? null : <span className="text-[11px] text-muted-foreground">Kairos: {price(p, currency, rate)}</span>;

  return (
    <form action={limitMode ? orderAction : buyAction} className="flex flex-col gap-5">
      <input type="hidden" name="symbol" value={symbol} />
      <input type="hidden" name="currency" value={currency} />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">How to buy</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["now", "Buy now", nowUsd != null ? `At the price now, ${price(nowUsd, currency, rate)}` : "At the price now"],
              ["limit", "Buy at a price", "Wait until the price falls to your price"],
            ] as const
          ).map(([mode, title, sub]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={values.mode === mode}
              onClick={() => onChange({ mode })}
              className={`flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                values.mode === mode ? "border-gold/60 bg-gold/5" : "border-border hover:bg-raised/60"
              }`}
            >
              <span className="text-sm font-medium">{title}</span>
              <span className="text-xs text-muted-foreground">{sub}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {limitMode && (
        <div className="flex flex-col gap-3 rounded-lg border border-border px-3 py-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="limit">Buy when the price falls to ({unit})</Label>
            <Input
              id="limit"
              name="limit"
              inputMode="decimal"
              value={values.limit}
              onChange={(e) => onChange({ limit: e.target.value })}
              className="num max-w-56"
              required
            />
            <span className={`text-xs ${values.limit && !limitOk ? "text-down" : "text-muted-foreground"}`}>
              {values.limit && !limitOk
                ? `Must be below the price now (${nowUsd != null ? price(nowUsd, currency, rate) : "loading"}). To buy at the price now, pick Buy now.`
                : nowUsd != null && limitUsd > 0
                  ? `${((1 - limitUsd / nowUsd) * 100).toFixed(1)}% below the price now. If the price never gets there, nothing is bought.`
                  : "If the price never gets there, nothing is bought."}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm">The order ends after</span>
            <input type="hidden" name="days" value={values.days} />
            <div className="flex gap-1.5" role="group" aria-label="The order ends after">
              {DAYS.map((d) => (
                <button
                  key={d.v}
                  type="button"
                  aria-pressed={values.days === d.v}
                  onClick={() => onChange({ days: d.v })}
                  className={`rounded-md px-3 py-1.5 text-sm ${values.days === d.v ? "bg-raised font-medium" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Kairos checks every minute of price since you placed the order. The first minute the price gets to yours, it buys at
            your price, or lower if the price jumped below it. Your money is set aside while the order waits.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="amount">Pretend money to put in ({unit})</Label>
        <Input
          id="amount"
          name="amount"
          inputMode="decimal"
          value={values.amount}
          onChange={(e) => onChange({ amount: e.target.value })}
          className="num max-w-56"
          required
        />
        <span className="text-xs text-muted-foreground">
          You have <span className="num">{money(freeUsd, currency, rate)}</span> free of{" "}
          <span className="num">{money(valueUsd, currency, rate)}</span>.
          {amountUsd > freeUsd * 1.0001 && <span className="text-down"> That is more than you have free.</span>}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="stop" className="text-down">
          Stop loss ({unit})
        </Label>
        <Input
          id="stop"
          name="stop"
          inputMode="decimal"
          value={values.stop}
          onChange={(e) => onChange({ stop: e.target.value })}
          className="num max-w-56"
          required
        />
        <span className={`text-xs ${values.stop && buy > 0 && !stopOk ? "text-down" : "text-muted-foreground"}`}>
          {!(buy > 0)
            ? "If the price falls here, everything left is sold."
            : values.stop && !stopOk
              ? `Must be below ${buyWords} (${price(buy, currency, rate)}).`
              : `${((1 - stopUsd / buy) * 100).toFixed(1)}% below ${buyWords}. If the price falls here, everything left is sold.`}
        </span>
        {kairosHint(kairos?.stop)}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-up">Targets ({unit})</legend>
        {values.tps.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="w-16 shrink-0 text-xs text-muted-foreground">Target {i + 1}</span>
            <Input
              aria-label={`Target ${i + 1}`}
              name={`tp${i + 1}`}
              inputMode="decimal"
              value={t}
              onChange={(e) => onChange({ tps: values.tps.map((v, j) => (j === i ? e.target.value : v)) })}
              className="num max-w-40"
              required
            />
            <span className="num w-14 text-xs text-muted-foreground">
              {Number.isFinite(tpUsd[i]) && buy > 0 ? fromBuy(tpUsd[i], buy) : ""}
            </span>
            <span className="text-xs text-muted-foreground">sells {pct(split[i], 0)}</span>
            {kairosHint(kairos?.tps[i])}
            {values.tps.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange({ tps: values.tps.filter((_, j) => j !== i) })}
                className="ml-auto text-muted-foreground"
                aria-label={`Remove target ${i + 1}`}
              >
                <X className="size-3.5" aria-hidden /> Remove
              </Button>
            )}
          </div>
        ))}
        {buy > 0 && !tpsOk && <span className="text-xs text-down">Each target must be above {buyWords}, and above the one before it.</span>}
        {values.tps.length < 5 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => {
              const last = tpUsd[tpUsd.length - 1];
              const base = buy > 0 ? buy : (nowUsd ?? 0);
              const step = Number.isFinite(last) && stopOk ? buy - stopUsd : base * 0.02;
              onChange({ tps: [...values.tps, toInput((Number.isFinite(last) ? last : base) + step, currency, rate)] });
            }}
          >
            <Plus className="size-3.5" /> Add a target
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          {kairos && (following ? "These follow Kairos's plan for your buy price until you change them. " : "Your own numbers. ")}
          With 5 targets it sells 30%, 25%, 20%, 15% and 10%, like Kairos. With fewer, an equal part at each. After target 1,
          the stop loss moves up to your buy price.
        </span>
      </fieldset>

      <div className="flex flex-col gap-1 rounded-lg bg-raised px-3 py-2.5 text-sm">
        {lossUsd != null && (
          <span>
            If the stop loss is hit, you lose about <span className="num text-down">{money(lossUsd, currency, rate)}</span>{" "}
            <span className="text-muted-foreground">({smallPct(lossShare)} of your practice money), plus fees.</span>
          </span>
        )}
        {gainUsd != null && (
          <span>
            If every target is reached, you make about <span className="num text-up">{money(gainUsd, currency, rate)}</span>,
            before fees.
          </span>
        )}
        {lossShare != null && lossShare > 0.02 && (
          <span className="text-gold">
            That is more than 2% of your practice money on one trade. Most traders risk 1% to 2%. Try less money or a closer stop loss.
          </span>
        )}
        {lossUsd == null && gainUsd == null && <span className="text-muted-foreground">Fill in the numbers to see what you could win or lose.</span>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? (limitMode ? "Placing" : "Buying") : limitMode ? "Place the order" : "Buy with pretend money"}
        </Button>
        <span className="text-xs text-muted-foreground">
          {limitMode
            ? "Nothing is bought until the price falls to yours. You can cancel any time on the My practice page."
            : "You buy at the price when you press the button. No time limit: it stays open until a stop, every target, or Sell now."}
        </span>
      </div>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-down">
          {state.message}
        </p>
      )}
    </form>
  );
}
