import Link from "next/link";

import EquityLoader from "@/components/chart/equity-loader";
import { PageTitle, Panel, Tile } from "@/components/panel";
import { getAccounts, getMoney, getMonthlySummaries, getPerformance, getTrades } from "@/lib/data";
import { coin, dateOnly, dateTime, money, pct, rMult, signedPct, words } from "@/lib/format";
import type { GroupStat } from "@/lib/types";

export const metadata = { title: "Performance · Kairos" };

const MIN_TRADES = 30; // spec 10: no conclusions before 30 closed trades

const GROUPS: [string, string][] = [
  ["by_coin", "By coin"],
  ["by_btc_mood", "By BTC mood"],
  ["by_confidence", "By confidence"],
  ["by_setup", "By setup"],
  ["by_news", "With or without big news"],
  ["by_time_of_day", "By time of day"],
];

function PatternTable({ title, rows }: { title: string; rows: Record<string, GroupStat> }) {
  const list = Object.entries(rows).sort((a, b) => b[1].trades - a[1].trades);
  return (
    <Panel title={title}>
      <table className="num w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="pb-2 font-normal">Group</th>
            <th className="pb-2 text-right font-normal">Trades</th>
            <th className="pb-2 text-right font-normal">Win rate</th>
            <th className="pb-2 text-right font-normal">Avg result</th>
          </tr>
        </thead>
        <tbody className="[&_td]:py-1.5">
          {list.map(([k, v]) => (
            <tr key={k} className="border-t border-border">
              <td className="font-sans">{k.endsWith("USDT") ? coin(k) : words(k)}</td>
              <td className="text-right">{v.trades}</td>
              <td className="text-right">{pct(v.win_rate, 0)}</td>
              <td className={`text-right ${v.expectancy_r > 0 ? "text-up" : "text-down"}`}>{rMult(v.expectancy_r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export default async function PerformancePage({ searchParams }: PageProps<"/performance">) {
  const sp = await searchParams;
  const accounts = await getAccounts();
  if (!accounts.length) {
    return (
      <>
        <PageTitle title="Performance" />
        <Panel>
          <p className="text-sm text-muted-foreground">No paper account yet. The worker creates one called Main on its next run.</p>
        </Panel>
      </>
    );
  }
  const account = accounts.find((a) => a.id === sp.account) ?? accounts[0];
  const [snap, trades, m, summaries] = await Promise.all([
    getPerformance(account.id),
    getTrades(account.id, 200),
    getMoney(),
    getMonthlySummaries(account.id),
  ]);
  const x = snap?.metrics ?? { trades: 0 };
  const closed = x.trades ?? 0;
  const enough = closed >= MIN_TRADES;
  const wins = Math.round((x.win_rate ?? 0) * closed);
  const bh = x.buy_and_hold?.total_return ?? null;
  const ret = x.total_return ?? 0;

  return (
    <>
      <PageTitle
        title="Performance"
        sub={`Paper results for ${account.name}, since ${dateOnly(account.start_at)}. Updated ${snap ? dateTime(snap.created_at) : "never"}.`}
        action={
          accounts.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {accounts.map((a) => (
                <Link
                  key={a.id}
                  href={`/performance?account=${a.id}`}
                  className={`rounded-lg px-3 py-1.5 text-sm ${a.id === account.id ? "bg-raised" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {a.name}
                </Link>
              ))}
            </div>
          )
        }
      />

      {!enough && (
        <div className="mb-4 flex flex-col gap-2 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3">
          <span className="font-medium">Not enough data yet</span>
          <span className="text-sm text-muted-foreground">
            {closed} of {MIN_TRADES} closed trades. Fewer trades than that can&apos;t tell luck from skill, so the numbers below are
            early and the patterns stay hidden.
          </span>
          <div className="h-1 overflow-hidden rounded-full bg-raised">
            <div className="h-full bg-gold" style={{ width: `${Math.min(100, (closed / MIN_TRADES) * 100)}%` }} />
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Tile label="Win rate" value={closed ? pct(x.win_rate, 0) : "n/a"} sub={`${wins} of ${closed} trades`} />
        <Tile label="Closed trades" value={closed} sub={`${x.open_trades ?? 0} open now`} />
        <Tile
          label="Profit after fees"
          value={signedPct(ret)}
          tone={ret > 0 ? "up" : ret < 0 ? "down" : undefined}
          sub={money(ret * account.start_balance_usd, m.currency, m.rate)}
        />
        <Tile
          label="Buy and hold"
          value={bh != null ? signedPct(bh) : "n/a"}
          sub={bh != null && enough ? (ret > bh ? "Kairos is ahead" : "Holding is ahead") : "Same coins, same dates"}
        />
        <Tile label="Expectancy" value={closed ? rMult(x.expectancy_r) : "n/a"} sub={x.expectancy_ci ? `95% range ${rMult(x.expectancy_ci[0])} to ${rMult(x.expectancy_ci[1])}` : "Average result per trade"} />
        <Tile label="Average win / loss" value={closed ? `${rMult(x.avg_win_r)} / ${rMult(x.avg_loss_r)}` : "n/a"} />
        <Tile label="Longest losing streak" value={x.longest_losing_streak ?? 0} sub="trades in a row" />
        <Tile label="Biggest drop" value={x.max_drawdown ? `-${pct(x.max_drawdown)}` : "0%"} sub="from a high point" />
        <Tile
          label="DUMP warnings right"
          value={x.dump_accuracy != null ? pct(x.dump_accuracy, 0) : "n/a"}
          sub={`${x.dump_warnings ?? 0} warnings checked`}
        />
        <Tile
          label="Targets reached"
          value={
            <span className="flex gap-2 text-base">
              {(x.tp_hit_rates ?? [null, null, null, null, null]).map((r, i) => (
                <span key={i} className="flex flex-col items-center">
                  <span className="text-[10px] text-muted-foreground">TP{i + 1}</span>
                  {r == null ? "n/a" : pct(r, 0)}
                </span>
              ))}
            </span>
          }
        />
      </div>

      <Panel title="Account value" className="mt-4">
        <EquityLoader points={x.equity_curve ?? []} />
        <p className="mt-2 text-xs text-muted-foreground">Change since the start, after fees and slippage.</p>
      </Panel>

      {enough && snap?.patterns && Object.keys(snap.patterns).length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-sm font-medium text-muted-foreground">Patterns</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {GROUPS.filter(([k]) => snap.patterns[k]).map(([k, label]) => (
              <PatternTable key={k} title={label} rows={snap.patterns[k]} />
            ))}
          </div>
        </>
      )}

      {summaries.length > 0 && (
        <Panel title="Monthly summary" className="mt-4">
          <div className="flex flex-col gap-4">
            {summaries.map((s) => (
              <div key={s.month} className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(s.month))}
                </span>
                <p className="leading-relaxed whitespace-pre-line">{s.text}</p>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Suggested changes are only ideas. Apply one only after a new backtest confirms it.</p>
          </div>
        </Panel>
      )}

      <Panel title="Trades" className="mt-4">
        {trades.length === 0 ? (
          <p className="text-sm text-muted-foreground">No paper trades yet. One opens when a scheduled report says PUMP.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[620px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">Opened</th>
                  <th className="pb-2 font-normal">Coin</th>
                  <th className="pb-2 text-right font-normal">Confidence</th>
                  <th className="pb-2 text-right font-normal">Result</th>
                  <th className="pb-2 text-right font-normal">Profit</th>
                  <th className="pb-2 text-right font-normal">Exit</th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-2">
                {trades.map((t) => (
                  <tr key={t.id} className="border-t border-border">
                    <td>
                      <Link href={`/trades/${t.id}`} className="text-muted-foreground hover:text-foreground">
                        {dateTime(t.opened_at)}
                      </Link>
                    </td>
                    <td className="font-sans">
                      <Link href={`/trades/${t.id}`} className="hover:text-gold">
                        {coin(t.symbol)}
                      </Link>
                    </td>
                    <td className="text-right">{pct(t.confidence, 0)}</td>
                    <td className={`text-right ${t.status === "open" ? "text-entry" : (t.r_multiple ?? 0) > 0 ? "text-up" : "text-down"}`}>
                      {t.status === "open" ? "Open" : rMult(t.r_multiple)}
                    </td>
                    <td className="text-right">{t.status === "open" ? "" : signedPct(t.pnl_pct)}</td>
                    <td className="text-right font-sans text-muted-foreground">{words(t.exit_reason) || ""}</td>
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
