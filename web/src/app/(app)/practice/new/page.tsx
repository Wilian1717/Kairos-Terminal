import { Flame } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import CancelOrderButton from "@/components/cancel-order-button";
import { CoinIcon } from "@/components/coin-icon";
import { Hint } from "@/components/hint";
import { KairosCheckHeader, KairosNotes, KairosWhy } from "@/components/kairos-check";
import MyAccountForm from "@/components/my-account-form";
import { PageTitle } from "@/components/panel";
import { SimpleAnswer } from "@/components/simple-answer";
import TradeWorkspace, { type FormSetup } from "@/components/trade-workspace";
import { checkState, kairosPlanFor } from "@/lib/checks";
import {
  SYMBOL_RE,
  getAccounts,
  getActiveModel,
  getHotList,
  getLatestReports,
  getMoney,
  getMoneyLeft,
  getNews,
  getSettings,
  myAccount,
} from "@/lib/data";
import { coin, dateTime, money, price } from "@/lib/format";
import { getLivePrice } from "@/lib/market";
import { nowMs } from "@/lib/time";
import type { Report } from "@/lib/types";

export const metadata = { title: "Trade it myself · Kairos" };

/** Starting values for the form, in USD: Kairos's plan if there is one, a simple one otherwise. */
function startValues(rep: Report | null, now: number, valueUsd: number, freeUsd: number, riskPct: number) {
  const k = kairosPlanFor(rep, now);
  let stop: number;
  let tps: number[];
  if (k) {
    ({ stop, tps } = k.plan);
  } else {
    // Stop 1.5 "normal moves" (ATR) below, targets at 1, 2 and 3 times that distance above
    const atr = rep?.atr && rep.atr > 0 ? rep.atr : now * 0.02;
    const dist = Math.min(1.5 * atr, now * 0.2);
    stop = now - dist;
    tps = [1, 2, 3].map((i) => now + i * dist);
  }
  // Money in: Kairos's suggestion on a PUMP, else the amount that loses your usual 1% at the stop loss
  const stopShare = (now - stop) / now;
  const pump = rep?.call === "PUMP" && rep.size_pct;
  const wanted = pump ? (rep.size_pct as number) * valueUsd : (riskPct * valueUsd) / stopShare;
  return { stop, tps, amount: Math.max(0, Math.min(wanted, freeUsd)) };
}

function CoinChips({ favorites, hot, selected }: { favorites: string[]; hot: string[]; selected: string }) {
  const chip = (s: string, isHot: boolean) => (
    <Link
      key={s}
      href={`/practice/new?s=${s}`}
      title={isHot ? "In the news today and traded more than usual" : undefined}
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${s === selected ? "bg-raised font-medium" : "text-muted-foreground hover:text-foreground"}`}
    >
      <CoinIcon symbol={s} size={16} />
      {coin(s)}
      {isHot && <Flame className="size-3.5 text-gold" aria-label="hot" />}
    </Link>
  );
  const hotOnly = hot.filter((s) => !favorites.includes(s));
  return (
    <div className="mb-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 w-16 text-xs text-muted-foreground">Favorites</span>
        {[...new Set([...favorites, ...(hot.includes(selected) || favorites.includes(selected) ? [] : [selected])])].map((s) =>
          chip(s, hot.includes(s)),
        )}
      </div>
      {hotOnly.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex w-16 items-center text-xs text-muted-foreground">
            Hot <Hint term="hotCoins" />
          </span>
          {hotOnly.map((s) => chip(s, true))}
        </div>
      )}
    </div>
  );
}

export default async function NewTradePage({ searchParams }: PageProps<"/practice/new">) {
  const sp = await searchParams;
  const [settings, hotList] = await Promise.all([getSettings(), getHotList()]);
  const asked = typeof sp.s === "string" ? sp.s.toUpperCase() : "";
  const symbol = SYMBOL_RE.test(asked) ? asked : (settings.watchlist[0] ?? "BTCUSDT");
  const starred = settings.watchlist.includes(symbol);
  const [accounts, m, reports, now, model] = await Promise.all([
    getAccounts(),
    getMoney(),
    getLatestReports(),
    getLivePrice(symbol),
    getActiveModel(),
  ]);
  const acc = myAccount(accounts);
  const rep = reports.find((r) => r.symbol === symbol) ?? null;
  const news = rep ? await getNews(rep.id) : [];
  const renderedAt = nowMs();
  const check = checkState(rep, symbol, renderedAt, starred);

  // The buy form, or why it can't be shown right now
  let setup: FormSetup | null = null;
  let blocker: ReactNode = null;
  if (!acc) {
    blocker = (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          First, start your own practice account. It is separate from Kairos&apos;s, so your results never mix with its results.
        </p>
        <MyAccountForm currency={m.currency} />
      </div>
    );
  } else {
    const { value, open, waiting, free } = await getMoneyLeft(acc);
    const already = open.find((t) => t.symbol === symbol);
    const order = waiting.find((o) => o.symbol === symbol);
    if (already) {
      blocker = (
        <p className="text-sm text-muted-foreground">
          You already have an open practice trade on {coin(symbol)}. One trade per coin at a time.{" "}
          <Link href={`/trades/${already.id}`} className="text-gold hover:underline">
            Open its trade screen
          </Link>
          , with the live price, Sell now and Kairos&apos;s check.
        </p>
      );
    } else if (order) {
      blocker = (
        <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
          <p className="text-muted-foreground">
            You have an order waiting to buy {coin(symbol)} at{" "}
            <span className="num text-foreground">{price(order.limit_price, m.currency, m.rate)}</span> with{" "}
            <span className="num text-foreground">{money(order.amount_usd, m.currency, m.rate)}</span>. It ends{" "}
            {dateTime(order.expires_at)}. One trade or order per coin at a time.{" "}
            <Link href="/practice" className="text-gold hover:underline">
              See your orders
            </Link>
          </p>
          <CancelOrderButton id={order.id} />
        </div>
      );
    } else if (free < 1) {
      blocker = (
        <p className="text-sm text-muted-foreground">
          All your practice money is in open trades or waiting orders. Sell a trade or cancel an order first.
        </p>
      );
    } else if (!now) {
      blocker = <p className="text-sm text-down">Could not get the price of {coin(symbol)} right now. Reload the page in a minute.</p>;
    } else {
      setup = { valueUsd: value, freeUsd: free, start: startValues(rep, now, value, free, settings.risk_pct) };
    }
  }

  const hours = rep?.horizon_hours ?? 16;
  const header = <KairosCheckHeader symbol={symbol} rep={rep} starred={starred} check={check} m={m} renderedAt={renderedAt} />;
  const notes = <KairosNotes symbol={symbol} proven={model?.edge_status === "proven"} />;
  const why = <KairosWhy symbol={symbol} rep={rep} news={news} />;

  return (
    <>
      <PageTitle
        title="Trade it myself"
        sub={
          <span className="inline-flex items-center">
            Buy a coin with pretend money and set your own stop loss and targets, with Kairos&apos;s full check next to you. Your
            trades are checked every hour, with the same rules as Kairos&apos;s own.
            <Hint term="myPractice" />
          </span>
        }
      />
      <CoinChips favorites={settings.watchlist} hot={(hotList?.coins ?? []).map((c) => c.symbol)} selected={symbol} />
      <TradeWorkspace
        key={symbol}
        symbol={symbol}
        report={rep}
        initialPrice={now}
        currency={m.currency}
        rate={m.rate}
        setup={setup}
        blocker={blocker}
        header={header}
        answer={rep ? <SimpleAnswer r={rep} hours={hours} currency={m.currency} rate={m.rate} /> : null}
        why={why}
        notes={notes}
        check={check}
        waitingForRegular={check.stale && check.autoAt > renderedAt}
      />
    </>
  );
}
