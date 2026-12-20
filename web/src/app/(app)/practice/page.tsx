import Link from "next/link";

import { CALL_MEANING, CallBadge } from "@/components/call-badge";
import EquityLoader from "@/components/chart/equity-loader";
import { Hint } from "@/components/hint";
import MyAccountForm from "@/components/my-account-form";
import OpenTradesLive from "@/components/open-trades-live";
import { PageTitle, Panel } from "@/components/panel";
import { CoinSummary, TradeRow } from "@/components/trade-story";
import { MIN_TRADES, StatTiles, TooEarly } from "@/components/trade-stats";
import { buttonVariants } from "@/components/ui/button";
import WaitingOrders from "@/components/waiting-orders";
import { getAccounts, getKairosAtEntry, getMoney, getOrders, getPerformance, getTrades, kairosMain, myAccount } from "@/lib/data";
import { coin, dateOnly, dateTime, money, pct, price, signedMoney, signedPct } from "@/lib/format";
import { nowMs } from "@/lib/time";
import { tradeMoney } from "@/lib/trade-math";
import { hoursText, totals, type Totals } from "@/lib/trade-stats";
import type { Call, Currency, KairosAtEntry, PracticeOrder, Trade } from "@/lib/types";

export const metadata = { title: "My practice · Kairos" };

type Money = { currency: Currency; rate: number };

/** What Kairos said when you bought, and its stop loss and targets next to yours. */
function KairosSaid({ k, trade, m }: { k: KairosAtEntry | undefined; trade: Trade; m: Money }) {
  if (!k) return <p className="text-xs text-muted-foreground">Kairos hadn&apos;t checked this coin when you bought.</p>;
  const plan = k.plan ?? (k.call === "PUMP" && k.stop != null ? { stop: k.stop, tps: k.tps } : null);
  const list = (tps: number[]) => tps.map((p) => price(p, m.currency, m.rate)).join(", ");
  return (
    <div className="flex flex-col gap-1.5 rounded-lg bg-raised px-3 py-2.5 text-sm">
      <span className="flex flex-wrap items-center gap-2">
        When you bought, Kairos said <CallBadge call={k.call} size="sm" />
        <span className="text-muted-foreground">
          {CALL_MEANING[k.call]}
          {k.call !== "SKIP" && k.confidence != null ? `, ${pct(k.confidence, 0)} confidence` : ""}
        </span>
      </span>
      {plan && (
        <span className="grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-[auto_1fr]">
          <span>Kairos&apos;s plan</span>
          <span className="num">
            stop loss {price(plan.stop, m.currency, m.rate)} · targets {list(plan.tps)}
          </span>
          <span>Your plan</span>
          <span className="num">
            stop loss {price(trade.stop, m.currency, m.rate)} · targets {list(trade.tps)}
          </span>
        </span>
      )}
    </div>
  );
}

function Versus({ you, kairos, youStart, kairosStart }: { you: Totals; kairos: Totals; youStart: number; kairosStart: number }) {
  // Balances differ, so compare in % of the starting money
  const r = (t: Totals, start: number) => (start ? t.profit / start : 0);
  const row = (label: string, a: string, b: string) => (
    <tr className="border-t border-border">
      <td className="font-sans text-muted-foreground">{label}</td>
      <td className="text-right">{a}</td>
      <td className="text-right">{b}</td>
    </tr>
  );
  return (
    <div className="flex flex-col gap-3">
      <table className="num w-full max-w-xl text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="pb-2 font-normal" />
            <th className="pb-2 text-right font-normal">You</th>
            <th className="pb-2 text-right font-normal">Kairos</th>
          </tr>
        </thead>
        <tbody className="[&_td]:py-1.5">
          {row("Finished trades", String(you.finished), String(kairos.finished))}
          {row("Made money", you.finished ? pct(you.winRate, 0) : "n/a", kairos.finished ? pct(kairos.winRate, 0) : "n/a")}
          {row("Total profit or loss", signedPct(r(you, youStart)), signedPct(r(kairos, kairosStart)))}
          {row("Average time held", hoursText(you.avgHoldHours), hoursText(kairos.avgHoldHours))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        Profit is shown as % of the starting money, because your account and Kairos&apos;s start with different amounts. Wait for{" "}
        {MIN_TRADES} finished trades each before deciding who is better.
      </p>
    </div>
  );
}

/** Your results split by what Kairos said when you bought. */
function FollowKairos({ trades, money, kairos, m }: { trades: Trade[]; money: Map<string, { profit: number | null }>; kairos: Map<string, KairosAtEntry>; m: Money }) {
  const groups: { key: Call | "none"; label: string }[] = [
    { key: "PUMP", label: "Kairos said PUMP (likely up)" },
    { key: "SKIP", label: "Kairos said SKIP (not sure)" },
    { key: "DUMP", label: "Kairos said DUMP (likely down)" },
    { key: "none", label: "Kairos hadn't checked" },
  ];
  const rows = groups
    .map((g) => {
      const list = trades.filter((t) => t.status === "closed" && (kairos.get(t.id)?.call ?? "none") === g.key);
      const profits = list.map((t) => money.get(t.id)?.profit ?? 0);
      return { ...g, n: list.length, won: profits.filter((p) => p > 0).length, profit: profits.reduce((a, b) => a + b, 0) };
    })
    .filter((r) => r.n > 0);
  if (!rows.length) return <p className="text-sm text-muted-foreground">Shows up after your first finished trade.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="num w-full min-w-[480px] text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="pb-2 font-normal">When you bought</th>
            <th className="pb-2 text-right font-normal">Trades</th>
            <th className="pb-2 text-right font-normal">Made money</th>
            <th className="pb-2 text-right font-normal">Profit or loss</th>
          </tr>
        </thead>
        <tbody className="[&_td]:py-1.5">
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-border">
              <td className="font-sans">{r.label}</td>
              <td className="text-right">{r.n}</td>
              <td className="text-right">{pct(r.won / r.n, 0)}</td>
              <td className={`text-right ${r.profit > 0 ? "text-up" : r.profit < 0 ? "text-down" : ""}`}>{signedMoney(r.profit, m.currency, m.rate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        If your PUMP trades do better than the others, Kairos&apos;s calls are helping you.
      </p>
    </div>
  );
}

const ORDER_END: Record<string, { label: string; tone: string }> = {
  filled: { label: "Bought", tone: "bg-up/10 text-up" },
  expired: { label: "Ended", tone: "bg-raised text-muted-foreground" },
  cancelled: { label: "Cancelled", tone: "bg-raised text-muted-foreground" },
};

/** Orders that finished: bought, ended without a buy, or cancelled. */
function FinishedOrders({ orders, m }: { orders: PracticeOrder[]; m: Money }) {
  return (
    <ul className="flex flex-col divide-y divide-border text-sm">
      {orders.map((o) => {
        const end = ORDER_END[o.status] ?? ORDER_END.cancelled;
        return (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
            <span className="flex items-center gap-2">
              <span className={`rounded-md px-2 py-0.5 text-xs ${end.tone}`}>{end.label}</span>
              {coin(o.symbol)} at <span className="num">{price(o.limit_price, m.currency, m.rate)}</span>
              <span className="text-xs text-muted-foreground">placed {dateTime(o.placed_at)}</span>
            </span>
            <span className="text-xs text-muted-foreground">
              {o.status === "filled" && o.trade_id ? (
                <Link href={`/trades/${o.trade_id}`} className="text-gold hover:underline">
                  Bought {dateTime(o.filled_at)} at <span className="num">{price(o.fill_price, m.currency, m.rate)}</span>. See the trade
                </Link>
              ) : (
                (o.note ?? (o.status === "cancelled" ? `You cancelled it ${dateTime(o.cancelled_at)}.` : ""))
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default async function PracticePage({ searchParams }: PageProps<"/practice">) {
  const sp = await searchParams;
  const [accounts, m] = await Promise.all([getAccounts(), getMoney()]);
  const mine = myAccount(accounts);
  const main = kairosMain(accounts);
  const newTrade = (
    <Link href="/practice/new" className={buttonVariants({ size: "lg" })}>
      New trade
    </Link>
  );

  if (!mine) {
    return (
      <>
        <PageTitle
          title="My practice"
          sub={
            <span className="inline-flex items-center">
              Your own trades with pretend money, separate from Kairos&apos;s.
              <Hint term="myPractice" />
            </span>
          }
        />
        <Panel title="Start your practice account">
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Pick a coin, use Kairos&apos;s stop loss and targets or set your own, and see how you do. Your results stay
              separate from Kairos&apos;s, so you can compare.
            </p>
            <MyAccountForm currency={m.currency} />
          </div>
        </Panel>
      </>
    );
  }

  const coinFilter = typeof sp.coin === "string" && /^[A-Z0-9]{2,15}USDT$/.test(sp.coin) ? sp.coin : null;
  const [trades, kairosTrades, snap, orders] = await Promise.all([
    getTrades(mine.id, 1000),
    main ? getTrades(main.id, 1000) : Promise.resolve([]),
    getPerformance(mine.id),
    getOrders(mine.id),
  ]);
  const waiting = orders.filter((o) => o.status === "waiting");
  const ended = orders.filter((o) => o.status !== "waiting").slice(0, 8);
  const reserved = waiting.reduce((sum, o) => sum + o.amount_usd, 0);
  const kairosAt = await getKairosAtEntry(trades.map((t) => t.id));
  const moneyMap = tradeMoney(trades, mine.start_balance_usd);
  const t = totals(trades, moneyMap, mine.start_balance_usd);
  const k = main ? totals(kairosTrades, tradeMoney(kairosTrades, main.start_balance_usd), main.start_balance_usd) : null;
  const open = trades.filter((tr) => tr.status === "open");
  const finished = trades.filter((tr) => tr.status === "closed" && (!coinFilter || tr.symbol === coinFilter));
  const used = open.reduce((s, tr) => s + (moneyMap.get(tr.id)?.invested ?? 0), 0);
  const href = (s: string | null) => (s ? `/practice?coin=${s}` : "/practice");

  return (
    <>
      <PageTitle
        title="My practice"
        sub={
          <span className="inline-flex items-center">
            Your own trades with pretend money, since {dateOnly(mine.start_at)}. Kairos checks your stop loss and targets every
            hour, with the same rules and fees as its own trades.
            <Hint term="myPractice" />
          </span>
        }
        action={newTrade}
      />

      {sp.order === "placed" && (
        <p role="status" className="mb-4 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 text-sm">
          Your order is placed. Kairos checks every minute of price at its hourly check, and buys at your price the first minute
          the price gets there.
        </p>
      )}
      <TooEarly finished={t.finished} who="your" />
      <StatTiles t={t} startUsd={mine.start_balance_usd} currency={m.currency} rate={m.rate} />
      <p className="mt-2 text-xs text-muted-foreground">
        <span className="num">{money(used, m.currency, m.rate)}</span> is in open trades right now
        {reserved > 0 && (
          <>
            , and <span className="num">{money(reserved, m.currency, m.rate)}</span> is set aside for waiting orders
          </>
        )}
        .
      </p>

      <Panel title="Open now" className="mt-4">
        {open.length ? (
          <OpenTradesLive
            trades={open}
            invested={Object.fromEntries(open.map((tr) => [tr.id, moneyMap.get(tr.id)?.invested ?? 0]))}
            currency={m.currency}
            rate={m.rate}
            canSell
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            No open trades. Press <span className="text-foreground">New trade</span>, or{" "}
            <span className="text-foreground">Trade it myself</span> on any coin&apos;s report.
          </p>
        )}
      </Panel>

      {(waiting.length > 0 || ended.length > 0) && (
        <Panel
          title={
            <span className="inline-flex items-center">
              Buy at a price <Hint term="buyAtPrice" />
            </span>
          }
          className="mt-4"
        >
          <div className="flex flex-col gap-4">
            {waiting.length ? (
              <WaitingOrders orders={waiting} currency={m.currency} rate={m.rate} renderedAt={new Date(nowMs()).toISOString()} />
            ) : (
              <p className="text-sm text-muted-foreground">No orders waiting right now.</p>
            )}
            {ended.length > 0 && (
              <details className="group">
                <summary className="cursor-pointer list-none text-xs text-muted-foreground hover:text-foreground">
                  <span className="group-open:hidden">+ Finished orders</span>
                  <span className="hidden group-open:inline">- Finished orders</span>
                </summary>
                <div className="mt-2">
                  <FinishedOrders orders={ended} m={m} />
                </div>
              </details>
            )}
          </div>
        </Panel>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {k && main && (
          <Panel title="You vs Kairos">
            <Versus you={t} kairos={k} youStart={mine.start_balance_usd} kairosStart={main.start_balance_usd} />
          </Panel>
        )}
        <Panel title="Did following Kairos help?">
          <FollowKairos trades={trades} money={moneyMap} kairos={kairosAt} m={m} />
        </Panel>
      </div>

      <Panel title="By coin" className="mt-4">
        {trades.length ? (
          <CoinSummary trades={trades} money={moneyMap} m={m} hrefFor={href} active={coinFilter} />
        ) : (
          <p className="text-sm text-muted-foreground">No trades yet.</p>
        )}
      </Panel>

      <Panel
        title={coinFilter ? `My finished ${coin(coinFilter)} trades` : "My finished trades"}
        className="mt-4"
        action={
          coinFilter && (
            <Link href="/practice" className="text-xs text-gold hover:underline">
              Show all coins
            </Link>
          )
        }
      >
        {finished.length ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">Newest first. Click a trade to see every buy and sell, with times and money.</p>
            {finished.map((tr) => (
              <TradeRow
                key={tr.id}
                trade={tr}
                invested={moneyMap.get(tr.id)?.invested ?? 0}
                profit={moneyMap.get(tr.id)?.profit ?? null}
                m={m}
                extra={<KairosSaid k={kairosAt.get(tr.id)} trade={tr} m={m} />}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No finished trades yet.</p>
        )}
      </Panel>

      <Panel title="My practice money over time" className="mt-4">
        <EquityLoader points={snap?.metrics?.equity_curve ?? []} />
        <p className="mt-2 text-xs text-muted-foreground">Change since the start, after fees. Updated every hour.</p>
      </Panel>
    </>
  );
}
