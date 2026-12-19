import Link from "next/link";

import { CALL_MEANING, CallBadge } from "@/components/call-badge";
import { CoinIcon } from "@/components/coin-icon";
import { Hint } from "@/components/hint";
import ManualTradeForm from "@/components/manual-trade-form";
import MyAccountForm from "@/components/my-account-form";
import { PageTitle, Panel } from "@/components/panel";
import { SYMBOL_RE, getAccounts, getLatestReports, getMoney, getOpenTrades, getSettings, myAccount } from "@/lib/data";
import { coin, pct, price, timeAgo } from "@/lib/format";
import { getLivePrice } from "@/lib/market";
import { hoursSince } from "@/lib/time";
import type { Report } from "@/lib/types";

export const metadata = { title: "Trade it myself · Kairos" };

/** Kairos's stop loss and targets for a buy right now, if they still make sense at this price. */
function kairosPlan(rep: Report | null, now: number): { stop: number; tps: number[] } | null {
  const plan = rep?.plan ?? (rep?.call === "PUMP" && rep.stop_loss != null ? { stop: rep.stop_loss, tps: rep.tps.map((t) => t.price) } : null);
  if (!plan || !(plan.stop < now)) return null;
  const tps = plan.tps.filter((p) => p > now);
  return tps.length ? { stop: plan.stop, tps } : null;
}

/** Starting values for the form, in USD: Kairos's plan if there is one, a simple one otherwise. */
function startValues(rep: Report | null, plan: { stop: number; tps: number[] } | null, now: number, valueUsd: number, freeUsd: number, riskPct: number) {
  let stop: number;
  let tps: number[];
  if (plan) {
    ({ stop, tps } = plan);
  } else {
    // Stop 1.5 "normal moves" (ATR) below, targets at 1, 2 and 3 times that distance above
    const atr = rep?.atr && rep.atr > 0 ? rep.atr : now * 0.02;
    const dist = Math.min(1.5 * atr, now * 0.2);
    stop = now - dist;
    tps = [1, 2, 3].map((k) => now + k * dist);
  }
  // Money in: Kairos's suggestion on a PUMP, else the amount that loses your usual 1% at the stop loss
  const stopShare = (now - stop) / now;
  const pump = rep?.call === "PUMP" && rep.size_pct;
  const wanted = pump ? (rep.size_pct as number) * valueUsd : (riskPct * valueUsd) / stopShare;
  return { stop, tps, amount: Math.max(0, Math.min(wanted, freeUsd)) };
}

export default async function NewTradePage({ searchParams }: PageProps<"/practice/new">) {
  const sp = await searchParams;
  const settings = await getSettings();
  const asked = typeof sp.s === "string" ? sp.s.toUpperCase() : "";
  const symbol = SYMBOL_RE.test(asked) ? asked : (settings.watchlist[0] ?? "BTCUSDT");
  const coins = [...new Set([...settings.watchlist, symbol])];
  const [accounts, m, reports, now] = await Promise.all([getAccounts(), getMoney(), getLatestReports(), getLivePrice(symbol)]);
  const acc = myAccount(accounts);
  const rep = reports.find((r) => r.symbol === symbol) ?? null;
  const plan = now ? kairosPlan(rep, now) : null;
  const body = await buyPart();

  async function buyPart() {
    if (!acc) {
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            First, start your own practice account. It is separate from Kairos&apos;s, so your results never mix with its results.
          </p>
          <MyAccountForm currency={m.currency} />
        </div>
      );
    }
    if (!now) {
      return <p className="text-sm text-down">Could not get the price of {coin(symbol)} right now. Reload the page in a minute.</p>;
    }
    const value = acc.start_balance_usd * acc.equity_multiplier;
    const open = await getOpenTrades(acc.id);
    const already = open.find((t) => t.symbol === symbol);
    const free = Math.max(0, 1 - open.reduce((s, t) => s + t.size_pct, 0)) * value;
    if (already) {
      return (
        <p className="text-sm text-muted-foreground">
          You already have an open practice trade on {coin(symbol)}.{" "}
          <Link href={`/trades/${already.id}`} className="text-gold hover:underline">
            See it
          </Link>
          . One trade per coin at a time.
        </p>
      );
    }
    if (free < 1) {
      return <p className="text-sm text-muted-foreground">All your practice money is in open trades. Sell one, or wait for one to finish.</p>;
    }
    const start = startValues(rep, plan, now, value, free, settings.risk_pct);
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          Price now: <span className="num font-medium">{price(now, m.currency, m.rate)}</span>{" "}
          <span className="text-muted-foreground">
            {plan
              ? "· the stop loss and targets below are Kairos's suggestion. Change them if you like."
              : "· the values below are a simple example plan. Change them to your own."}
          </span>
        </p>
        <ManualTradeForm
          key={symbol}
          symbol={symbol}
          nowUsd={now}
          currency={m.currency}
          rate={m.rate}
          valueUsd={value}
          freeUsd={free}
          start={start}
          kairos={plan}
        />
      </div>
    );
  }

  return (
    <>
      <PageTitle
        title="Trade it myself"
        sub={
          <span className="inline-flex items-center">
            Buy a coin with pretend money and set your own stop loss and targets. Kairos checks them every hour, with the same rules
            as its own trades.
            <Hint term="myPractice" />
          </span>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">Coin</span>
        {coins.map((s) => (
          <Link
            key={s}
            href={`/practice/new?s=${s}`}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${s === symbol ? "bg-raised font-medium" : "text-muted-foreground hover:text-foreground"}`}
          >
            <CoinIcon symbol={s} size={16} />
            {coin(s)}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel
          title={
            <span className="flex items-center gap-2">
              <CoinIcon symbol={symbol} size={20} /> Buy {coin(symbol)}
            </span>
          }
        >
          {body}
        </Panel>

        <Panel title="Kairos's suggestion">
          {!rep ? (
            <p className="text-sm text-muted-foreground">Kairos hasn&apos;t checked {coin(symbol)} yet. Press Analyze on its page for a check.</p>
          ) : (
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between">
                <CallBadge call={rep.call} />
                <span className="text-xs text-muted-foreground">checked {timeAgo(rep.created_at)}</span>
              </div>
              <p>
                {CALL_MEANING[rep.call]}
                {rep.call !== "SKIP" && rep.confidence != null && (
                  <span className="text-muted-foreground"> · {pct(rep.confidence, 0)} confidence</span>
                )}
              </p>
              <p className={rep.call === "DUMP" ? "text-gold" : "text-muted-foreground"}>
                {rep.call === "PUMP"
                  ? "Kairos would buy. Here is its plan:"
                  : rep.call === "DUMP"
                    ? "Kairos thinks the price may fall and would not buy. If you buy anyway, this is where it would put the stop loss and targets:"
                    : "Kairos would wait. If you buy anyway, this is where it would put the stop loss and targets:"}
              </p>
              {plan ? (
                <dl className="num grid grid-cols-[auto_1fr_auto] gap-x-3 gap-y-1">
                  <dt className="font-sans text-down">Stop loss</dt>
                  <dd className="text-right">{price(plan.stop, m.currency, m.rate)}</dd>
                  <dd className="text-right text-xs text-muted-foreground">{now ? `${((plan.stop / now - 1) * 100).toFixed(1)}%` : ""}</dd>
                  {plan.tps.map((p, i) => (
                    <div key={i} className="contents">
                      <dt className="font-sans text-up">Target {i + 1}</dt>
                      <dd className="text-right">{price(p, m.currency, m.rate)}</dd>
                      <dd className="text-right text-xs text-muted-foreground">{now ? `+${((p / now - 1) * 100).toFixed(1)}%` : ""}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No suggestion for the price right now (the price has moved past Kairos&apos;s levels, or this check is from before
                  suggestions existed). Press Analyze on the coin&apos;s page for a fresh one.
                </p>
              )}
              {hoursSince(rep.created_at) > 8 && (
                <p className="text-xs text-muted-foreground">This check is a few hours old. Press Analyze on the coin&apos;s page for a fresh one.</p>
              )}
              <Link href={`/coin/${symbol}`} className="text-xs text-gold hover:underline">
                Full report and chart
              </Link>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
