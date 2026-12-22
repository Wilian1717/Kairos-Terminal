import { redirect } from "next/navigation";

import DashboardLive, { type OpenRow } from "@/components/dashboard/dashboard-live";
import { HotCoins } from "@/components/hot-coins";
import { nextRegularCheck } from "@/lib/checks";
import { ACTIVITY_DAYS, buildEvents, greeting, staticNotices, waitingWords } from "@/lib/dashboard";
import {
  DEFAULT_WATCHLIST,
  SYMBOL_RE,
  getAccounts,
  getActiveModel,
  getCheckStats,
  getHotList,
  getHotPicks,
  getLastRuns,
  getLatestReports,
  getMoney,
  getNewsAlerts,
  getNewsBrakes,
  getOrders,
  getRecentChecks,
  getSettings,
  getTrades,
  kairosMain,
  myAccount,
} from "@/lib/data";
import { clock, timeAgo } from "@/lib/format";
import { nowMs } from "@/lib/time";
import { tradeMoney } from "@/lib/trade-math";

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  // Old links like /?s=SOLUSDT open the coin's own page, where its chart and check now live
  const sp = await searchParams;
  const asked = typeof sp.s === "string" ? sp.s.toUpperCase() : null;
  if (asked && SYMBOL_RE.test(asked)) redirect(`/coin/${asked}`);

  const now = nowMs();
  const weekAgo = new Date(now - ACTIVITY_DAYS * 24 * 3600e3).toISOString();
  const [settings, m, accounts, reports, runs, model, hotList, hotPicks, brakes, checks, alerts] = await Promise.all([
    getSettings(),
    getMoney(),
    getAccounts(),
    getLatestReports(),
    getLastRuns(),
    getActiveModel(),
    getHotList(),
    getHotPicks(),
    getNewsBrakes(),
    getRecentChecks(weekAgo),
    getNewsAlerts(weekAgo),
  ]);
  const watchlist = settings.watchlist.length ? settings.watchlist : DEFAULT_WATCHLIST;
  const mine = myAccount(accounts);
  const main = kairosMain(accounts);
  const [myTrades, kTrades, orders, stats] = await Promise.all([
    mine ? getTrades(mine.id, 1000) : [],
    main ? getTrades(main.id, 1000) : [],
    mine ? getOrders(mine.id) : [],
    main ? getCheckStats(main.start_at) : null,
  ]);

  // Money per trade, the same way the practice pages work it out
  const myMoney = mine ? tradeMoney(myTrades, mine.start_balance_usd) : new Map();
  const kMoney = main ? tradeMoney(kTrades, main.start_balance_usd) : new Map();
  const profits = new Map([...myMoney, ...kMoney]);
  const allTrades = [...myTrades, ...kTrades];
  const open: OpenRow[] = allTrades
    .filter((t) => t.status === "open")
    .sort((a, b) => b.opened_at.localeCompare(a.opened_at))
    .map((t) => ({ trade: t, invested: profits.get(t.id)?.invested ?? 0 }));
  const waiting = orders.filter((o) => o.status === "waiting");

  const notices = staticNotices({
    now,
    myOpen: myTrades.filter((t) => t.status === "open"),
    allTrades,
    reports,
    orders,
    brakes,
    alerts,
    main,
    runs,
    m,
  });
  const events = buildEvents({ now, trades: allTrades, profits, orders, checks, brakes, alerts, modelAt: model?.created_at ?? null, m });

  const analyze = runs.analyze;
  const paper = runs.paper;
  const status = [
    analyze ? `Coins last checked ${clock(new Date(analyze.finished_at ?? analyze.started_at).getTime())}` : "No check yet",
    `next check ${clock(nextRegularCheck(now))}`,
    paper ? `trades checked ${timeAgo(paper.finished_at ?? paper.started_at, now)}` : null,
  ].filter(Boolean);

  return (
    <>
      <div className="mb-4 flex flex-col gap-1">
        <h1 className="text-xl font-medium">{greeting(now)}</h1>
        <p className="text-sm text-muted-foreground">{status.join(" · ")}</p>
      </div>
      <DashboardLive
        m={{ currency: m.currency, rate: m.rate }}
        now={now}
        mine={mine ? { value: mine.start_balance_usd * mine.equity_multiplier, start: mine.start_balance_usd } : null}
        kairos={
          main
            ? {
                value: main.start_balance_usd * main.equity_multiplier,
                start: main.start_balance_usd,
                finished: kTrades.filter((t) => t.status === "closed").length,
                waiting: stats ? waitingWords(stats) : "",
              }
            : null
        }
        open={open}
        orders={waiting.map((o) => ({ id: o.id, symbol: o.symbol, limit_price: o.limit_price }))}
        notices={notices}
        events={events}
        favorites={watchlist.map((s) => {
          const r = reports.find((x) => x.symbol === s);
          return { symbol: s, call: r?.call ?? null, lowLiquidity: r?.low_liquidity ?? false };
        })}
        hot={<HotCoins list={hotList} picks={hotPicks} watchlist={watchlist} m={m} now={now} />}
      />
    </>
  );
}
