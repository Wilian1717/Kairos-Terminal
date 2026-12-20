import { redirect } from "next/navigation";

import ChartLoader from "@/components/chart/chart-loader";
import { HotCoins } from "@/components/hot-coins";
import LiveWatchlist from "@/components/live-watchlist";
import { Panel } from "@/components/panel";
import { ReportCard } from "@/components/report-card";
import { callMarkers, reportLevels } from "@/lib/chart-data";
import {
  DEFAULT_WATCHLIST,
  SYMBOL_RE,
  getAccounts,
  getActiveModel,
  getDumpResults,
  getHotList,
  getHotPicks,
  getLatestReports,
  getMainBalanceUsd,
  getMoney,
  getNews,
  getReportHistory,
  getSettings,
  getTradesForSymbol,
  kairosMain,
} from "@/lib/data";
import { isFuture, nowMs } from "@/lib/time";

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const settings = await getSettings();
  const watchlist = settings.watchlist.length ? settings.watchlist : DEFAULT_WATCHLIST;
  const asked = typeof sp.s === "string" ? sp.s.toUpperCase() : null;
  // A valid coin that isn't on the watchlist gets its own page
  if (asked && !watchlist.includes(asked) && SYMBOL_RE.test(asked)) redirect(`/coin/${asked}`);
  const selected = asked && watchlist.includes(asked) ? asked : watchlist[0];

  const [reports, m, model, accounts, balance, history, trades, dumps, hotList, hotPicks] = await Promise.all([
    getLatestReports(),
    getMoney(),
    getActiveModel(),
    getAccounts(),
    getMainBalanceUsd(),
    getReportHistory(selected, 60),
    getTradesForSymbol(selected),
    getDumpResults(selected),
    getHotList(),
    getHotPicks(),
  ]);
  const latest = reports.find((r) => r.symbol === selected) ?? null;
  const news = latest ? await getNews(latest.id) : [];
  const main = kairosMain(accounts);
  const pausedUntil = main && isFuture(main.paused_until) ? main.paused_until : null;
  const rows = watchlist.map((s) => {
    const r = reports.find((x) => x.symbol === s);
    return { symbol: s, call: r?.call ?? null, lowLiquidity: r?.low_liquidity ?? false };
  });

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_400px]">
        <aside className="lg:row-span-2 xl:row-span-1">
          <h2 className="mb-2 hidden px-3 text-xs text-muted-foreground lg:block">Favorites</h2>
          <LiveWatchlist rows={rows} selected={selected} currency={m.currency} rate={m.rate} />
        </aside>

        <Panel className="min-w-0">
          <ChartLoader
            symbol={selected}
            levels={reportLevels(latest)}
            markers={callMarkers(history, trades, dumps)}
            currency={m.currency}
            rate={m.rate}
          />
        </Panel>

        <div className="min-w-0 lg:col-start-2 xl:col-start-auto">
          {latest ? (
            <ReportCard
              report={latest}
              news={news}
              currency={m.currency}
              rate={m.rate}
              balanceUsd={balance}
              edgeProven={model?.edge_status === "proven"}
              pausedUntil={pausedUntil}
            />
          ) : (
            <Panel>
              <p className="text-sm text-muted-foreground">
                No report for this coin yet. The worker writes one every 4 hours, or press Analyze for one now.
              </p>
            </Panel>
          )}
        </div>
      </div>
      <div className="mt-4">
        <HotCoins list={hotList} picks={hotPicks} watchlist={watchlist} m={m} now={nowMs()} />
      </div>
    </>
  );
}
