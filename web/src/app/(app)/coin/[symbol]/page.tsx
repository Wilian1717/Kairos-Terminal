import Link from "next/link";
import { notFound } from "next/navigation";

import { CallBadge } from "@/components/call-badge";
import ChartLoader from "@/components/chart/chart-loader";
import { CoinIcon } from "@/components/coin-icon";
import { FavoriteStar } from "@/components/favorite-star";
import { PageTitle, Panel } from "@/components/panel";
import { ReportCard } from "@/components/report-card";
import RequestButton from "@/components/request-button";
import { callMarkers, reportLevels } from "@/lib/chart-data";
import {
  SYMBOL_RE,
  getAccounts,
  getActiveModel,
  getDumpResults,
  getMainBalanceUsd,
  getMoney,
  getNews,
  getReportHistory,
  getSettings,
  getTradesForSymbol,
  kairosMain,
} from "@/lib/data";
import { coin, dateTime, pct, price, riskX } from "@/lib/format";
import { isFuture } from "@/lib/time";
import type { Report, Trade } from "@/lib/types";

async function symbolFrom(params: Promise<{ symbol: string }>) {
  const { symbol } = await params;
  const s = decodeURIComponent(symbol).toUpperCase();
  return SYMBOL_RE.test(s) ? s : null;
}

export async function generateMetadata({ params }: PageProps<"/coin/[symbol]">) {
  const s = await symbolFrom(params);
  return { title: s ? `${coin(s)} · Kairos` : "Kairos" };
}

function Result({ r, trade, dumpOk }: { r: Report; trade?: Trade; dumpOk?: boolean }) {
  if (r.call === "PUMP") {
    if (!trade) return <span className="text-muted-foreground">No practice trade</span>;
    if (trade.status === "open")
      return (
        <Link href={`/trades/${trade.id}`} className="text-entry hover:underline">
          Still open
        </Link>
      );
    return (
      <Link href={`/trades/${trade.id}`} className={`hover:underline ${(trade.r_multiple ?? 0) > 0 ? "text-up" : "text-down"}`}>
        {riskX(trade.r_multiple)}
      </Link>
    );
  }
  if (r.call === "DUMP") {
    if (dumpOk == null) return <span className="text-muted-foreground">Waiting</span>;
    return dumpOk ? <span className="text-up">Right</span> : <span className="text-down">Wrong</span>;
  }
  return <span className="text-muted-foreground">No trade</span>;
}

export default async function CoinPage({ params }: PageProps<"/coin/[symbol]">) {
  const symbol = await symbolFrom(params);
  if (!symbol) notFound();

  const [history, m, model, accounts, balance, trades, dumps, settings] = await Promise.all([
    getReportHistory(symbol, 60),
    getMoney(),
    getActiveModel(),
    getAccounts(),
    getMainBalanceUsd(),
    getTradesForSymbol(symbol),
    getDumpResults(symbol),
    getSettings(),
  ]);
  const starred = settings.watchlist.includes(symbol);
  const latest = history[0] ?? null;
  const news = latest ? await getNews(latest.id) : [];
  const main = kairosMain(accounts);
  const pausedUntil = main && isFuture(main.paused_until) ? main.paused_until : null;
  const tradeByReport = new Map(trades.filter((t) => t.report_id).map((t) => [t.report_id as string, t]));
  const dumpByReport = new Map(dumps.map((d) => [d.report_id, d.success]));

  return (
    <>
      <PageTitle
        title={
          <span className="flex items-center gap-2.5">
            <CoinIcon symbol={symbol} size={28} />
            {coin(symbol)} <span className="text-muted-foreground">/ USDT</span>
            <FavoriteStar symbol={symbol} starred={starred} />
          </span>
        }
        sub={
          starred
            ? "One of your favorites: Kairos checks it every 4 hours. The chart, the latest call and every past call."
            : "Tap the star to add it to your favorites, so Kairos checks it every 4 hours. The chart, the latest call and every past call."
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Panel className="min-w-0">
          <ChartLoader
            symbol={symbol}
            levels={reportLevels(latest)}
            markers={callMarkers(history, trades, dumps)}
            currency={m.currency}
            rate={m.rate}
          />
        </Panel>
        <div className="min-w-0">
          {latest ? (
            <ReportCard
              report={latest}
              news={news}
              currency={m.currency}
              rate={m.rate}
              balanceUsd={balance}
              edgeProven={model?.edge_status === "proven"}
              starred={starred}
              pausedUntil={pausedUntil}
            />
          ) : (
            <Panel>
              <div className="flex flex-col items-start gap-4">
                <p className="text-sm text-muted-foreground">
                  No call for {coin(symbol)} yet. Press Analyze and one appears in about 1 to 2 minutes. Coins traded less than $50M a day get no call.
                </p>
                <RequestButton kind="analyze" symbol={symbol} label={`Analyze ${coin(symbol)}`} />
              </div>
            </Panel>
          )}
        </div>
      </div>

      <Panel title="Past calls" className="mt-4">
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">No calls yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">Time</th>
                  <th className="pb-2 font-normal">Call</th>
                  <th className="pb-2 text-right font-normal">Confidence</th>
                  <th className="pb-2 text-right font-normal">Price</th>
                  <th className="pb-2 text-right font-normal">How it turned out</th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-2">
                {history.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="text-muted-foreground">{dateTime(r.created_at)}</td>
                    <td>
                      <CallBadge call={r.call} size="sm" />
                    </td>
                    <td className="text-right">{r.call !== "SKIP" ? pct(r.confidence, 0) : ""}</td>
                    <td className="text-right">{price(r.entry, m.currency, m.rate)}</td>
                    <td className="text-right">
                      <Result r={r} trade={tradeByReport.get(r.id)} dumpOk={dumpByReport.get(r.id)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
