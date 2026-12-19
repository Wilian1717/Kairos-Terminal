"use client";

import { Plus, X } from "lucide-react";
import { useActionState, useState } from "react";

import { openManualTrade } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { money, pct, price } from "@/lib/format";
import { sellSplit } from "@/lib/trade-math";
import type { Currency } from "@/lib/types";

/** A price as a plain input value in the chosen currency (no thousands commas). */
function toInput(usd: number, currency: Currency, rate: number): string {
  if (currency === "IDR") {
    const idr = usd * rate;
    return String(Number(idr.toFixed(idr >= 100 ? 0 : idr >= 1 ? 2 : 4)));
  }
  const a = Math.abs(usd);
  return String(Number(usd.toFixed(a >= 10 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 4 : 6)));
}

export default function ManualTradeForm({
  symbol,
  nowUsd,
  currency,
  rate,
  valueUsd,
  freeUsd,
  start,
  kairos,
}: {
  symbol: string;
  nowUsd: number;
  currency: Currency;
  rate: number;
  valueUsd: number;
  freeUsd: number;
  start: { stop: number; tps: number[]; amount: number };
  /** Kairos's stop loss and targets for a buy now, if it has them */
  kairos: { stop: number; tps: number[] } | null;
}) {
  const [state, action, pending] = useActionState(openManualTrade, null);
  const [amount, setAmount] = useState(String(Math.floor(start.amount * (currency === "IDR" ? rate : 1))));
  const [stop, setStop] = useState(toInput(start.stop, currency, rate));
  const [tps, setTps] = useState(start.tps.map((t) => toInput(t, currency, rate)));

  // Everything below is only a preview; the server checks it all again
  const toUsd = (s: string) => {
    const v = Number(s.replace(/[, ]/g, ""));
    return Number.isFinite(v) && s.trim() !== "" ? (currency === "IDR" ? v / rate : v) : NaN;
  };
  const amountUsd = toUsd(amount);
  const stopUsd = toUsd(stop);
  const tpUsd = tps.map(toUsd);
  const split = sellSplit(tps.length);
  const useKairos = () => {
    if (!kairos) return;
    setStop(toInput(kairos.stop, currency, rate));
    setTps(kairos.tps.map((t) => toInput(t, currency, rate)));
  };
  const kairosHint = (usd: number | undefined) =>
    usd == null ? null : <span className="text-[11px] text-muted-foreground">Kairos: {price(usd, currency, rate)}</span>;

  const stopOk = stopUsd > 0 && stopUsd < nowUsd;
  const tpsOk = tpUsd.every((t, i) => t > nowUsd && (i === 0 || t > tpUsd[i - 1]));
  const lossUsd = stopOk && amountUsd > 0 ? amountUsd * (1 - stopUsd / nowUsd) : null;
  const gainUsd = tpsOk && amountUsd > 0 ? amountUsd * tpUsd.reduce((s, t, i) => s + split[i] * (t / nowUsd - 1), 0) : null;
  const lossShare = lossUsd != null ? lossUsd / valueUsd : null;
  const unit = currency === "IDR" ? "Rp" : "$";

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="symbol" value={symbol} />
      <input type="hidden" name="currency" value={currency} />

      <div className="flex flex-col gap-2">
        <Label htmlFor="amount">Pretend money to put in ({unit})</Label>
        <Input
          id="amount"
          name="amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="num max-w-56"
          required
        />
        <span className="text-xs text-muted-foreground">
          You have <span className="num">{money(freeUsd, currency, rate)}</span> free of{" "}
          <span className="num">{money(valueUsd, currency, rate)}</span>.
          {amountUsd > freeUsd * 1.0001 && <span className="text-down"> That is more than you have free.</span>}
        </span>
      </div>

      {kairos && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-sm">
          <span>
            Kairos suggests a stop loss at <span className="num">{price(kairos.stop, currency, rate)}</span> and{" "}
            {kairos.tps.length} target{kairos.tps.length > 1 ? "s" : ""}.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={useKairos}>
            Use Kairos&apos;s plan
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="stop" className="text-down">
          Stop loss ({unit})
        </Label>
        <Input
          id="stop"
          name="stop"
          inputMode="decimal"
          value={stop}
          onChange={(e) => setStop(e.target.value)}
          className="num max-w-56"
          required
        />
        <span className={`text-xs ${stop && !stopOk ? "text-down" : "text-muted-foreground"}`}>
          {stop && !stopOk
            ? `Must be below the price now (${price(nowUsd, currency, rate)}).`
            : `${((1 - stopUsd / nowUsd) * 100).toFixed(1)}% below the price now. If the price falls here, everything left is sold.`}
        </span>
        {kairosHint(kairos?.stop)}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-up">Targets ({unit})</legend>
        {tps.map((t, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-xs text-muted-foreground">Target {i + 1}</span>
            <Input
              aria-label={`Target ${i + 1}`}
              name={`tp${i + 1}`}
              inputMode="decimal"
              value={t}
              onChange={(e) => setTps(tps.map((v, j) => (j === i ? e.target.value : v)))}
              className="num max-w-40"
              required
            />
            <span className="num w-20 text-xs text-muted-foreground">
              {Number.isFinite(tpUsd[i]) ? `${tpUsd[i] > nowUsd ? "+" : ""}${((tpUsd[i] / nowUsd - 1) * 100).toFixed(1)}%` : ""}
            </span>
            <span className="text-xs text-muted-foreground">sells {pct(split[i], 0)}</span>
            {kairosHint(kairos?.tps[i])}
            {tps.length > 1 && (
              <button
                type="button"
                onClick={() => setTps(tps.filter((_, j) => j !== i))}
                className="ml-auto rounded p-1 text-muted-foreground hover:bg-raised hover:text-foreground"
                aria-label={`Remove target ${i + 1}`}
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        ))}
        {!tpsOk && <span className="text-xs text-down">Each target must be above the price now, and above the one before it.</span>}
        {tps.length < 5 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => {
              const last = tpUsd[tpUsd.length - 1];
              const step = Number.isFinite(last) && stopOk ? nowUsd - stopUsd : nowUsd * 0.02;
              setTps([...tps, toInput((Number.isFinite(last) ? last : nowUsd) + step, currency, rate)]);
            }}
          >
            <Plus className="size-3.5" /> Add a target
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          With 5 targets it sells 30%, 25%, 20%, 15% and 10%, like Kairos. With fewer, an equal part at each. After target 1,
          the stop loss moves up to your buy price.
        </span>
      </fieldset>

      <div className="flex flex-col gap-1 rounded-lg bg-raised px-3 py-2.5 text-sm">
        {lossUsd != null && (
          <span>
            If the stop loss is hit, you lose about <span className="num text-down">{money(lossUsd, currency, rate)}</span>{" "}
            <span className="text-muted-foreground">({pct(lossShare, 1)} of your practice money), plus fees.</span>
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
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Buying" : "Buy with pretend money"}
        </Button>
        <span className="text-xs text-muted-foreground">
          You buy at the price when you press the button. No time limit: it stays open until a stop, every target, or Sell now.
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
