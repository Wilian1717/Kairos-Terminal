import Link from "next/link";

import AccountForm from "@/components/account-form";
import EquityLoader from "@/components/chart/equity-loader";
import { Hint } from "@/components/hint";
import { KairosTabs } from "@/components/kairos-tabs";
import OpenTradesLive from "@/components/open-trades-live";
import { PageTitle, Panel, Tile } from "@/components/panel";
import { gradeSummary } from "@/components/live-report-card";
import { CoinSummary, TradeRow } from "@/components/trade-story";
import { MIN_TRADES, StatTiles, TooEarly } from "@/components/trade-stats";
import { waitingWords } from "@/lib/dashboard";
import { getAccounts, getCheckGrades, getCheckStats, getMoney, getMonthlySummaries, getNewsBrakes, getPerformance, getTrades } from "@/lib/data";
import { coin, dateOnly, dateTime, money, pct, riskX, signedPct } from "@/lib/format";
import { plainWord, type TermKey } from "@/lib/glossary";
import { isFuture } from "@/lib/time";
import { tradeMoney } from "@/lib/trade-math";
import { totals } from "@/lib/trade-stats";
import type { GroupStat } from "@/lib/types";

import { toggleAccount } from "../actions";

export const metadata = { title: "Kairos trades · Kairos" };

const GROUPS: [string, string, TermKey | null][] = [
  ["by_coin", "By coin", null],
  ["by_btc_mood", "By Bitcoin's mood", "btcMood"],
  ["by_confidence", "By confidence", "confidence"],
  ["by_setup", "By situation", "setup"],
  ["by_news", "With or without big news", null],
  ["by_time_of_day", "By time of day (UTC)", null],
];

function PatternTable({ title, hint, rows }: { title: string; hint: TermKey | null; rows: Record<string, GroupStat> }) {
  const list = Object.entries(rows).sort((a, b) => b[1].trades - a[1].trades);
  return (
    <Panel title={<span className="inline-flex items-center">{title}{hint && <Hint term={hint} />}</span>}>
      <table className="num w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="pb-2 font-normal">Group</th>
            <th className="pb-2 text-right font-normal">Trades</th>
            <th className="pb-2 text-right font-normal">Made money</th>
            <th className="pb-2 text-right font-normal">Average result</th>
          </tr>
        </thead>
        <tbody className="[&_td]:py-1.5">
          {list.map(([k, v]) => (
            <tr key={k} className="border-t border-border">
              <td className="font-sans">{k.endsWith("USDT") ? coin(k) : plainWord(k)}</td>
              <td className="text-right">{v.trades}</td>
              <td className="text-right">{pct(v.win_rate, 0)}</td>
              <td className={`text-right ${v.expectancy_r > 0 ? "text-up" : "text-down"}`}>{riskX(v.expectancy_r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export default async function KairosPage({ searchParams }: PageProps<"/kairos">) {
  const sp = await searchParams;
  const all = await getAccounts();
  const accounts = all.filter((a) => a.kind !== "manual");
  const m = await getMoney();
  if (!accounts.length) {
    return (
      <>
        <PageTitle title="Kairos trades" />
        <KairosTabs active="trades" />
        <Panel>
          <p className="text-sm text-muted-foreground">No account yet. Kairos makes one called Main on its next run.</p>
        </Panel>
      </>
    );
  }
  const account = accounts.find((a) => a.id === sp.account) ?? accounts[0];
  const coinFilter = typeof sp.coin === "string" && /^[A-Z0-9]{2,15}USDT$/.test(sp.coin) ? sp.coin : null;
  const [snap, trades, summaries, brakes, grades, checkStats] = await Promise.all([
    getPerformance(account.id),
    getTrades(account.id, 1000),
    getMonthlySummaries(account.id),
    getNewsBrakes(),
    getCheckGrades(),
    getCheckStats(account.start_at),
  ]);
  const card = gradeSummary(grades);
  const pump = card.byCall.PUMP;
  const brakesDone = brakes.filter((b) => b.outcome);
  const avoided = brakesDone.filter((b) => b.outcome === "loss_avoided").length;
  const missed = brakesDone.filter((b) => b.outcome === "win_missed").length;
  const moneyMap = tradeMoney(trades, account.start_balance_usd);
  const t = totals(trades, moneyMap, account.start_balance_usd);
  const x = snap?.metrics ?? { trades: 0 };
  const bh = x.buy_and_hold?.total_return ?? null;
  const ret = account.start_balance_usd ? t.profit / account.start_balance_usd : 0;
  const open = trades.filter((tr) => tr.status === "open");
  const finished = trades.filter((tr) => tr.status === "closed" && (!coinFilter || tr.symbol === coinFilter));
  const href = (s: string | null) => {
    const q = new URLSearchParams();
    if (account.id !== accounts[0].id) q.set("account", account.id);
    if (s) q.set("coin", s);
    const qs = q.toString();
    return qs ? `/kairos?${qs}` : "/kairos";
  };

  return (
    <>
      <PageTitle
        title="Kairos trades"
        sub={`Kairos buys and sells by itself with pretend money whenever a scheduled check says PUMP. Every trade is here, step by step. Account: ${account.name}, since ${dateOnly(account.start_at)}.`}
        action={
          accounts.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {accounts.map((a) => (
                <Link
                  key={a.id}
                  href={a.id === accounts[0].id ? "/kairos" : `/kairos?account=${a.id}`}
                  className={`rounded-lg px-3 py-1.5 text-sm ${a.id === account.id ? "bg-raised" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {a.name}
                </Link>
              ))}
            </div>
          )
        }
      />
      <KairosTabs active="trades" />

      <TooEarly finished={t.finished} who="these" />
      <StatTiles t={t} startUsd={account.start_balance_usd} currency={m.currency} rate={m.rate} />
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          label={
            <span className="inline-flex items-center">
              If you just held <Hint term="buyHold" />
            </span>
          }
          value={bh != null ? signedPct(bh) : "n/a"}
          sub={bh != null && t.finished >= MIN_TRADES ? (ret > bh ? "Kairos did better" : "Holding did better") : "same coins, same dates"}
        />
        <Tile
          label={
            <span className="inline-flex items-center">
              DUMP warnings right <Hint term="dumpRight" />
            </span>
          }
          value={x.dump_accuracy != null ? pct(x.dump_accuracy, 0) : "n/a"}
          sub={`${x.dump_warnings ?? 0} warnings checked`}
        />
        <Tile
          label={
            <span className="inline-flex items-center">
              News brake <Hint term="newsBrake" />
            </span>
          }
          value={`${brakes.length} ${brakes.length === 1 ? "time" : "times"}`}
          sub={
            brakesDone.length
              ? `afterwards: ${avoided} loss${avoided === 1 ? "" : "es"} avoided, ${missed} win${missed === 1 ? "" : "s"} missed, ${brakesDone.length - avoided - missed} neither`
              : brakes.length
                ? "results show up about 16 hours later"
                : "bad news hasn't stopped a buy yet"
          }
        />
        <Tile
          label={
            <span className="inline-flex items-center">
              Report card <Hint term="reportCard" />
            </span>
          }
          value={card.total ? `${card.total.toLocaleString("en-US")} ${card.total === 1 ? "check" : "checks"}` : "None yet"}
          sub={
            <>
              {pump.n
                ? `after PUMP: up first ${Math.round(pump.n * pump.up)} of ${pump.n}`
                : card.total
                  ? "no PUMP marked yet"
                  : "marked 20 hours after each check"}
              {" · "}
              <Link href="/kairos/tests#report-card" className="text-gold hover:underline">
                See all
              </Link>
            </>
          }
        />
      </div>

      <Panel title="Open now" className="mt-4">
        {open.length ? (
          <OpenTradesLive
            trades={open}
            invested={Object.fromEntries(open.map((tr) => [tr.id, moneyMap.get(tr.id)?.invested ?? 0]))}
            currency={m.currency}
            rate={m.rate}
            canSell={false}
          />
        ) : (
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p>
              No open trades right now. Kairos buys only when a scheduled check says PUMP, and most checks say SKIP, so this
              can take a while.
            </p>
            {!t.finished && <p className="rounded-lg bg-raised px-3 py-2.5">{waitingWords(checkStats)}</p>}
          </div>
        )}
      </Panel>

      <Panel title="By coin" className="mt-4">
        {trades.length ? (
          <CoinSummary trades={trades} money={moneyMap} m={m} hrefFor={href} active={coinFilter} />
        ) : (
          <p className="text-sm text-muted-foreground">No trades yet.</p>
        )}
      </Panel>

      <Panel
        title={coinFilter ? `Finished ${coin(coinFilter)} trades` : "All finished trades"}
        className="mt-4"
        action={
          coinFilter && (
            <Link href={href(null)} className="text-xs text-gold hover:underline">
              Show all coins
            </Link>
          )
        }
      >
        {finished.length ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">Newest first. Click a trade to see every buy and sell, with times and money.</p>
            {finished.map((tr) => (
              <TradeRow key={tr.id} trade={tr} invested={moneyMap.get(tr.id)?.invested ?? 0} profit={moneyMap.get(tr.id)?.profit ?? null} m={m} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No finished trades yet.</p>
        )}
      </Panel>

      <Panel title="Practice money over time" className="mt-4">
        <EquityLoader points={x.equity_curve ?? []} />
        <p className="mt-2 text-xs text-muted-foreground">
          Change since the start, after fees. Updated {snap ? dateTime(snap.created_at) : "never"}.
        </p>
      </Panel>

      {t.finished >= MIN_TRADES && snap?.patterns && Object.keys(snap.patterns).length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-sm font-medium text-muted-foreground">What worked and what didn&apos;t</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {GROUPS.filter(([k]) => snap.patterns[k]).map(([k, label, hint]) => (
              <PatternTable key={k} title={label} hint={hint} rows={snap.patterns[k]} />
            ))}
          </div>
        </>
      )}

      {summaries.length > 0 && (
        <Panel title="Monthly notes from the AI" className="mt-4">
          <div className="flex flex-col gap-4">
            {summaries.map((s) => (
              <div key={s.month} className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(s.month))}
                </span>
                <p className="leading-relaxed whitespace-pre-line">{s.text}</p>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">These are only ideas. Change a setting only after a new test on past prices agrees.</p>
          </div>
        </Panel>
      )}

      <h2 className="mt-8 mb-3 text-sm font-medium text-muted-foreground">Kairos&apos;s accounts</h2>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {accounts.map((a) => {
          const cooling = isFuture(a.paused_until);
          return (
            <div key={a.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{a.name}</span>
                <span
                  className={`rounded-md px-2 py-0.5 text-xs ${
                    a.status === "paused" ? "bg-raised text-muted-foreground" : cooling ? "bg-gold/10 text-gold" : "bg-up/10 text-up"
                  }`}
                >
                  {a.status === "paused" ? "Paused by you" : cooling ? "Taking a break" : "Active"}
                </span>
              </div>
              <span className="text-xs text-muted-foreground">
                Started with <span className="num">{money(a.start_balance_usd, m.currency, m.rate)}</span> on {dateOnly(a.start_at)} ·
                risks {pct(a.risk_pct, 1)} per trade
                {cooling && ` · break until ${dateTime(a.paused_until)}`}
              </span>
              <form action={toggleAccount} className="self-end">
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="status" value={a.status} />
                <button type="submit" className="text-xs text-muted-foreground hover:text-foreground">
                  {a.status === "active" ? "Pause" : "Resume"}
                </button>
              </form>
            </div>
          );
        })}
      </div>
      <Panel title="Add another account for Kairos" className="mt-4">
        <AccountForm currency={m.currency} />
        <p className="mt-3 text-xs text-muted-foreground">
          Try a different amount or risk. Every Kairos account follows the same calls, starting from the next PUMP.
        </p>
      </Panel>
    </>
  );
}
