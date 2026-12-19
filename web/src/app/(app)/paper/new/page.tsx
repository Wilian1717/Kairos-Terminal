import Link from "next/link";

import { CALL_MEANING, CallBadge } from "@/components/call-badge";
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

/** Starting values for the form, in USD. Kairos's plan when it says PUMP, a simple one otherwise. */
function startValues(rep: Report | null, now: number, valueUsd: number, freeUsd: number, riskPct: number) {
  const pump = rep?.call === "PUMP" && rep.stop_loss != null && rep.stop_loss < now && rep.tps.some((t) => t.price > now);
  let stop: number;
  let tps: number[];
  if (pump) {
    stop = rep.stop_loss as number;
    tps = rep.tps.map((t) => t.price).filter((p) => p > now);
  } else {
    // Stop 1.5 "normal moves" (ATR) below, targets at 1, 2 and 3 times that distance above
    const atr = rep?.atr && rep.atr > 0 ? rep.atr : now * 0.02;
    const dist = Math.min(1.5 * atr, now * 0.2);
    stop = now - dist;
    tps = [1, 2, 3].map((k) => now + k * dist);
  }
  // Money in: Kairos's suggestion on a PUMP, else the amount that risks your usual 1% at the stop
  const stopShare = (now - stop) / now;
  const wanted = pump && rep.size_pct ? rep.size_pct * valueUsd : (riskPct * valueUsd) / stopShare;
  return { stop, tps, amount: Math.max(0, Math.min(wanted, freeUsd)), fromKairos: pump };
}

export default async function NewTradePage({ searchParams }: PageProps<"/paper/new">) {
  const sp = await searchParams;
  const settings = await getSettings();
  const asked = typeof sp.s === "string" ? sp.s.toUpperCase() : "";
  const symbol = SYMBOL_RE.test(asked) ? asked : (settings.watchlist[0] ?? "BTCUSDT");
  const coins = [...new Set([...settings.watchlist, symbol])];
  const [accounts, m, reports, now] = await Promise.all([getAccounts(), getMoney(), getLatestReports(), getLivePrice(symbol)]);
  const acc = myAccount(accounts);
  const rep = reports.find((r) => r.symbol === symbol) ?? null;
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
    const start = startValues(rep, now, value, free, settings.risk_pct);
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          Price now: <span className="num font-medium">{price(now, m.currency, m.rate)}</span>{" "}
          <span className="text-muted-foreground">
            {start.fromKairos
              ? "· stop loss and targets copied from Kairos's plan. Change them if you like."
              : "· starting values are a simple example plan. Change them to your own."}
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
            href={`/paper/new?s=${s}`}
            className={`rounded-lg px-3 py-1.5 text-sm ${s === symbol ? "bg-raised font-medium" : "text-muted-foreground hover:text-foreground"}`}
          >
            {coin(s)}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title={`Buy ${coin(symbol)}`}>
          {body}
        </Panel>

        <Panel title="What Kairos said">
          {!rep ? (
            <p className="text-sm text-muted-foreground">Kairos hasn&apos;t checked {coin(symbol)} yet.</p>
          ) : (
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between">
                <CallBadge call={rep.call} />
                <span className="text-xs text-muted-foreground">{timeAgo(rep.created_at)}</span>
              </div>
              <p>
                {CALL_MEANING[rep.call]}
                {rep.call !== "SKIP" && rep.confidence != null && (
                  <span className="text-muted-foreground"> · {pct(rep.confidence, 0)} confidence</span>
                )}
              </p>
              {rep.call === "PUMP" && rep.stop_loss != null && (
                <dl className="num grid grid-cols-2 gap-x-4 gap-y-1">
                  <dt className="font-sans text-muted-foreground">Buy at</dt>
                  <dd className="text-right">{price(rep.entry, m.currency, m.rate)}</dd>
                  <dt className="font-sans text-down">Stop loss</dt>
                  <dd className="text-right">{price(rep.stop_loss, m.currency, m.rate)}</dd>
                  {rep.tps.map((t) => (
                    <div key={t.n} className="contents">
                      <dt className="font-sans text-up">Target {t.n}</dt>
                      <dd className="text-right">{price(t.price, m.currency, m.rate)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {rep.call === "SKIP" && (
                <p className="text-muted-foreground">Kairos would wait. You can still practice, and later see who was right.</p>
              )}
              {rep.call === "DUMP" && (
                <p className="text-gold">Kairos thinks the price may fall. Buying now goes against its warning.</p>
              )}
              {hoursSince(rep.created_at) > 8 && (
                <p className="text-xs text-muted-foreground">This check is a few hours old. Press Analyze on the dashboard for a fresh one.</p>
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
