"use client";

import { Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import ChartLoader from "@/components/chart/chart-loader";
import type { ChartLevels } from "@/components/chart/price-chart";
import { CoinIcon } from "@/components/coin-icon";
import { Hint } from "@/components/hint";
import ManualTradeForm, { fromInput, toInput, type TradeValues } from "@/components/manual-trade-form";
import { Panel } from "@/components/panel";
import { useWorkerRequest } from "@/components/request-button";
import { Button } from "@/components/ui/button";
import { bigMove, kairosPlanFor, type CheckState } from "@/lib/checks";
import { clock, coin, money, pct, price, signedMoney } from "@/lib/format";
import { sellSplit } from "@/lib/trade-math";
import type { Currency, Report } from "@/lib/types";
import { useLivePrices } from "@/lib/use-live-prices";

export interface FormSetup {
  valueUsd: number;
  freeUsd: number;
  /** starting values, in USD */
  start: { amount: number; stop: number; tps: number[] };
}

type Money = { currency: Currency; rate: number };

/** "Kairos is checking", "Check again", and the automatic check when the last one is out of date. */
function CheckStatus({ symbol, check, waitingForRegular }: { symbol: string; check: CheckState; waitingForRegular: boolean }) {
  const { status, message, busy, start } = useWorkerRequest("analyze");
  const [waiting, setWaiting] = useState(waitingForRegular);

  useEffect(() => {
    if (!check.stale) return;
    const timer = setTimeout(
      () => {
        setWaiting(false);
        // One automatic check per coin and 4-hour bar, so a reload never asks twice
        const key = `kairos-auto-check:${check.guardKey}`;
        try {
          if (sessionStorage.getItem(key)) return;
          sessionStorage.setItem(key, "1");
        } catch {
          return; // no storage: leave it to the button
        }
        void start({ symbol, auto: true });
      },
      Math.max(0, check.autoAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [check.stale, check.autoAt, check.guardKey, symbol, start]);

  const name = coin(symbol);
  return (
    <div className="flex flex-col gap-2">
      {busy ? (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-entry/10 px-3 py-2 text-sm text-entry">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
          <span>
            Kairos is checking {name} now. This takes about 1 to 2 minutes, and this page updates by itself.
          </span>
        </p>
      ) : check.stale && waiting ? (
        <p className="rounded-lg bg-raised px-3 py-2 text-sm text-muted-foreground">
          A new 4-hour bar just closed. Kairos&apos;s regular check of your favorites runs in a few minutes, and this page
          updates by itself.
        </p>
      ) : check.stale && check.reason ? (
        <p className="rounded-lg bg-raised px-3 py-2 text-sm text-muted-foreground">{check.reason}</p>
      ) : null}
      {status === "error" && message && (
        <p role="alert" className="text-sm text-down">
          {message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => start({ symbol })}>
          <RefreshCw className="size-3.5" aria-hidden /> Check again
        </Button>
        <span className="text-xs text-muted-foreground">A fresh check with the newest prices and news. It never buys anything.</span>
      </div>
    </div>
  );
}

/** Kairos's stop loss and targets for your buy price, with what each would mean in money. */
function KairosPlan({
  report,
  buy,
  limitMode,
  amountUsd,
  m,
  onUse,
}: {
  report: Report;
  buy: number | null;
  limitMode: boolean;
  amountUsd: number;
  m: Money;
  onUse: (() => void) | null;
}) {
  if (report.low_liquidity) return null;
  const k = buy && buy > 0 ? kairosPlanFor(report, buy) : null;
  if (!buy || !k) {
    return (
      <p className="rounded-lg bg-raised/60 px-3 py-2.5 text-xs text-muted-foreground">
        {limitMode && !buy
          ? "Type your price to see Kairos's plan for it."
          : "No plan for this price yet. Press Check again for a fresh one."}
      </p>
    );
  }
  const { plan, replanned } = k;
  const pump = report.call === "PUMP";
  const split = sellSplit(plan.tps.length);
  const from = (p: number) => {
    const v = (p / buy - 1) * 100;
    return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
  };
  const show = (usd: number) => price(usd, m.currency, m.rate);
  const withMoney = amountUsd > 0;
  return (
    <div className="flex flex-col gap-2.5 rounded-lg bg-raised/60 px-3 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="font-medium">
          {pump ? "Kairos's plan" : "If you buy anyway"} for a buy at <span className="num">{show(buy)}</span>
        </span>
        {onUse && (
          <Button type="button" variant="outline" size="sm" onClick={onUse}>
            Use Kairos&apos;s plan
          </Button>
        )}
      </div>
      {!pump && (
        <p className="text-xs text-muted-foreground">
          Kairos itself would not buy now. This is where it would put the stop loss and targets if it did.
        </p>
      )}
      {replanned && (
        <p className="flex items-center text-xs text-muted-foreground">
          Kairos&apos;s rules applied to {limitMode ? "your price" : "the price now"}, not a new check. The call above is still from
          the last check.
          <Hint term="replan" />
        </p>
      )}
      <dl className="num grid grid-cols-[auto_auto_1fr] items-baseline gap-x-3 gap-y-1.5">
        <dt className="font-sans text-down">Stop loss</dt>
        <dd className="text-right">{show(plan.stop)}</dd>
        <dd className="text-right text-xs text-muted-foreground">
          {from(plan.stop)}
          {withMoney && <span className="text-down"> · {signedMoney(-amountUsd * (1 - plan.stop / buy), m.currency, m.rate)}</span>}
        </dd>
        {plan.tps.map((p, i) => {
          // Hit rates come from tests of the same rules, so they also fit a plan for another price
          const hit = pump ? (report.tps[i]?.hit_rate ?? null) : null;
          return (
            <div key={i} className="contents">
              <dt className="font-sans text-up">Target {i + 1}</dt>
              <dd className="text-right">{show(p)}</dd>
              <dd className="text-right text-xs text-muted-foreground">
                {from(p)} · sells {pct(split[i], 0)}
                {withMoney && <span className="text-up"> · {signedMoney(amountUsd * split[i] * (p / buy - 1), m.currency, m.rate)}</span>}
                {hit != null && <span> · reached {pct(hit, 0)} in tests</span>}
              </dd>
            </div>
          );
        })}
      </dl>
      {withMoney && (
        <p className="text-xs text-muted-foreground">
          Money for <span className="num">{money(amountUsd, m.currency, m.rate)}</span> put in, before fees.
        </p>
      )}
    </div>
  );
}

/** The Trade it myself page: the chart, your form and Kairos's full check side by side.
 *  The form's numbers live here, so the chart lines and Kairos's plan follow what you type. */
export default function TradeWorkspace({
  symbol,
  report,
  initialPrice,
  currency,
  rate,
  setup,
  blocker,
  header,
  answer,
  why,
  notes,
  check,
  waitingForRegular,
}: {
  symbol: string;
  report: Report | null;
  initialPrice: number | null;
  currency: Currency;
  rate: number;
  setup: FormSetup | null;
  /** shown instead of the form (no account, a trade already open, ...) */
  blocker: ReactNode;
  header: ReactNode;
  answer: ReactNode;
  why: ReactNode;
  notes: ReactNode;
  check: CheckState;
  waitingForRegular: boolean;
}) {
  const m = { currency, rate };
  const ticks = useLivePrices([symbol]);
  const live = ticks[symbol]?.price ?? initialPrice;
  const [v, setV] = useState<TradeValues>(() => ({
    mode: "now",
    amount: setup ? String(Math.floor(setup.start.amount * (currency === "IDR" ? rate : 1))) : "",
    limit: "",
    days: "3",
    stop: setup ? toInput(setup.start.stop, currency, rate) : "",
    tps: setup ? setup.start.tps.map((t) => toInput(t, currency, rate)) : [""],
  }));
  // false while the stop loss and targets are still Kairos's plan for your buy price
  const [own, setOwn] = useState(false);

  const usd = (s: string) => fromInput(s, currency, rate);
  const buyFor = (vals: TradeValues): number | null => {
    if (vals.mode === "now") return live;
    const l = usd(vals.limit);
    return l > 0 ? l : null;
  };
  const buy = buyFor(v);
  const k = buy ? kairosPlanFor(report, buy) : null;
  const planValues = (plan: { stop: number; tps: number[] }) => ({
    stop: toInput(plan.stop, currency, rate),
    tps: plan.tps.map((t) => toInput(t, currency, rate)),
  });

  const onChange = (patch: Partial<TradeValues>) => {
    const typedPlan = "stop" in patch || "tps" in patch;
    let next = { ...v, ...patch };
    if (patch.mode === "limit" && !next.limit && live) {
      // A first guess: Kairos's nearest floor below the price, else 2% below
      const floor = report?.levels?.supports?.map((l) => l.price).find((p) => p < live && p > live * 0.85);
      next = { ...next, limit: toInput(floor ?? live * 0.98, currency, rate) };
    }
    if (!typedPlan && !own && (patch.mode || "limit" in patch)) {
      // Your stop loss and targets follow Kairos's plan for your buy price until you change them
      const b = buyFor(next);
      const kp = b ? kairosPlanFor(report, b) : null;
      if (kp) next = { ...next, ...planValues(kp.plan) };
    }
    setV(next);
    if (typedPlan) setOwn(true);
  };
  const applyKairos = k
    ? () => {
        setV({ ...v, ...planValues(k.plan) });
        setOwn(false);
      }
    : null;

  const stopUsd = usd(v.stop);
  const limitUsd = usd(v.limit);
  const levels: ChartLevels = {
    mine: !!setup,
    supports: report?.levels?.supports?.map((l) => l.price) ?? [],
    resistances: report?.levels?.resistances?.map((l) => l.price) ?? [],
    ...(setup
      ? {
          entry: v.mode === "limit" && limitUsd > 0 ? limitUsd : null,
          stop: stopUsd > 0 ? stopUsd : null,
          tps: v.tps
            .map((t, i) => ({ n: i + 1, price: usd(t), hit_rate: null }))
            .filter((t) => Number.isFinite(t.price) && t.price > 0),
        }
      : {}),
  };
  const move = live ? bigMove(report, live) : null;
  const amountUsd = usd(v.amount);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Panel className="min-w-0 xl:col-span-2">
        <ChartLoader symbol={symbol} levels={levels} currency={currency} rate={rate} />
      </Panel>

      <div className="order-2 min-w-0 xl:order-1">
        <Panel
          title={
            <span className="flex items-center gap-2">
              <CoinIcon symbol={symbol} size={20} /> Buy {coin(symbol)}
            </span>
          }
          action={
            live != null && (
              <span className="text-xs text-muted-foreground">
                Price now <span className="num text-sm text-foreground">{price(live, currency, rate)}</span>
              </span>
            )
          }
        >
          {setup ? (
            <ManualTradeForm
              symbol={symbol}
              currency={currency}
              rate={rate}
              nowUsd={live}
              valueUsd={setup.valueUsd}
              freeUsd={setup.freeUsd}
              values={v}
              onChange={onChange}
              kairos={k?.plan ?? null}
              following={!own}
            />
          ) : (
            blocker
          )}
        </Panel>
      </div>

      <div className="order-1 flex min-w-0 flex-col gap-4 xl:order-2">
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 md:p-5">
          {header}
          <CheckStatus symbol={symbol} check={check} waitingForRegular={waitingForRegular} />
          {move && report && (
            <div className="flex gap-2.5 rounded-lg border border-gold/40 bg-gold/5 px-3 py-2.5 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
              <div className="flex flex-col gap-0.5">
                <span className="font-medium">Big move since the check</span>
                <span className="text-muted-foreground">
                  {move.text} The check was at {clock(new Date(report.created_at).getTime())}, when the price was{" "}
                  {price(report.plan?.entry ?? report.entry, currency, rate)}. Press Check again for a fresh look before you buy.
                </span>
              </div>
            </div>
          )}
          {answer}
          {report && (
            <KairosPlan
              report={report}
              buy={buy}
              limitMode={v.mode === "limit"}
              amountUsd={setup && amountUsd > 0 ? amountUsd : 0}
              m={m}
              onUse={setup ? applyKairos : null}
            />
          )}
          {notes}
        </section>
        {why}
      </div>
    </div>
  );
}
