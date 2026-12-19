import Link from "next/link";

import EquityLoader from "@/components/chart/equity-loader";
import { Hint } from "@/components/hint";
import { PageTitle, Panel, Tile } from "@/components/panel";
import { getAccounts, getMoney, getMonthlySummaries, getPerformance, getTrades } from "@/lib/data";
import { coin, dateOnly, dateTime, money, pct, riskX, signedPct } from "@/lib/format";
import { plainWord, type TermKey } from "@/lib/glossary";
import type { GroupStat } from "@/lib/types";

export const metadata = { title: "Results · Kairos" };

const MIN_TRADES = 30; // spec 10: no conclusions before 30 finished trades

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

function Label({ text, term }: { text: string; term: TermKey }) {
  return (
    <span className="inline-flex items-center">
      {text}
      <Hint term={term} />
    </span>
  );
}

export default async function PerformancePage({ searchParams }: PageProps<"/performance">) {
  const sp = await searchParams;
  const accounts = await getAccounts();
  if (!accounts.length) {
    return (
      <>
        <PageTitle title="Results" />
        <Panel>
          <p className="text-sm text-muted-foreground">No practice account yet. Kairos makes one called Main on its next run.</p>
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
  const mine = account.kind === "manual";

  return (
    <>
      <PageTitle
        title="Results"
        sub={`${mine ? "How your own practice trades went" : `How the practice trades of ${account.name} went`}, since ${dateOnly(account.start_at)}. Pretend money only. Updated ${
          snap ? dateTime(snap.created_at) : "never"
        }.`}
        action={
          accounts.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {accounts.map((a) => (
                <Link
                  key={a.id}
                  href={`/performance?account=${a.id}`}
                  className={`rounded-lg px-3 py-1.5 text-sm ${a.id === account.id ? "bg-raised" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {a.kind === "manual" ? "My trades" : `Kairos: ${a.name}`}
                </Link>
              ))}
            </div>
          )
        }
      />

      {!enough && (
        <div className="mb-4 flex flex-col gap-2 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3">
          <span className="font-medium">Too early to judge</span>
          <span className="text-sm text-muted-foreground">
            {closed} of {MIN_TRADES} finished trades. With fewer than {MIN_TRADES}, good or bad results could just be luck, so the
            numbers below are only a first look and the &quot;what worked&quot; tables stay hidden.
          </span>
          <div className="h-1 overflow-hidden rounded-full bg-raised">
            <div className="h-full bg-gold" style={{ width: `${Math.min(100, (closed / MIN_TRADES) * 100)}%` }} />
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Tile label="Trades that made money" value={closed ? pct(x.win_rate, 0) : "n/a"} sub={`${wins} of ${closed} trades`} />
        <Tile label="Finished trades" value={closed} sub={`${x.open_trades ?? 0} still open`} />
        <Tile
          label="Total profit or loss"
          value={signedPct(ret)}
          tone={ret > 0 ? "up" : ret < 0 ? "down" : undefined}
          sub={`${money(ret * account.start_balance_usd, m.currency, m.rate)}, after fees`}
        />
        <Tile
          label={<Label text="If you just held" term="buyHold" />}
          value={bh != null ? signedPct(bh) : "n/a"}
          sub={bh != null && enough ? (ret > bh ? (mine ? "You did better" : "Kairos did better") : "Holding did better") : "Same coins, same dates"}
        />
        <Tile
          label={<Label text="Average result" term="avgResult" />}
          value={closed ? riskX(x.expectancy_r) : "n/a"}
          sub={x.expectancy_ci ? `Likely between ${riskX(x.expectancy_ci[0])} and ${riskX(x.expectancy_ci[1])}` : "Per trade"}
        />
        <Tile
          label={<Label text="Average win / loss" term="risk" />}
          value={closed ? <span className="text-xl">{`${riskX(x.avg_win_r)} / ${riskX(x.avg_loss_r)}`}</span> : "n/a"}
        />
        <Tile label={<Label text="Losses in a row" term="streak" />} value={x.longest_losing_streak ?? 0} sub="the most so far" />
        <Tile label={<Label text="Biggest drop" term="biggestDrop" />} value={x.max_drawdown ? `-${pct(x.max_drawdown)}` : "0%"} sub="from the highest point" />
        {!mine && (
          <Tile
            label={<Label text="DUMP warnings right" term="dumpRight" />}
            value={x.dump_accuracy != null ? pct(x.dump_accuracy, 0) : "n/a"}
            sub={`${x.dump_warnings ?? 0} warnings checked`}
          />
        )}
        <Tile
          label={<Label text="Targets reached" term="target" />}
          value={
            <span className="flex gap-2 text-base">
              {(x.tp_hit_rates ?? [null, null, null, null, null]).map((r, i) => (
                <span key={i} className="flex flex-col items-center">
                  <span className="text-[10px] text-muted-foreground">T{i + 1}</span>
                  {r == null ? "n/a" : pct(r, 0)}
                </span>
              ))}
            </span>
          }
        />
      </div>

      <Panel title="Practice money over time" className="mt-4">
        <EquityLoader points={x.equity_curve ?? []} />
        <p className="mt-2 text-xs text-muted-foreground">Change since the start, after fees.</p>
      </Panel>

      {enough && snap?.patterns && Object.keys(snap.patterns).length > 0 && (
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

      <Panel title="All practice trades" className="mt-4">
        {trades.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {mine ? (
              <>
                No trades yet.{" "}
                <Link href="/paper/new" className="text-gold hover:underline">
                  Make your first one
                </Link>
                .
              </>
            ) : (
              "No practice trades yet. Kairos opens one by itself when a scheduled check says PUMP. Most checks say SKIP, so this can take a while."
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[620px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">Bought</th>
                  <th className="pb-2 font-normal">Coin</th>
                  <th className="pb-2 text-right font-normal">{mine ? "Kairos's confidence" : "Confidence"}</th>
                  <th className="pb-2 text-right font-normal">Result</th>
                  <th className="pb-2 text-right font-normal">Profit</th>
                  <th className="pb-2 text-right font-normal">How it ended</th>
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
                      {t.status === "open" ? "Still open" : riskX(t.r_multiple)}
                    </td>
                    <td className="text-right">{t.status === "open" ? "" : signedPct(t.pnl_pct)}</td>
                    <td className="text-right font-sans text-muted-foreground">{plainWord(t.exit_reason)}</td>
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
