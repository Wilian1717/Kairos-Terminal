import Link from "next/link";

import AccountForm from "@/components/account-form";
import EquityLoader from "@/components/chart/equity-loader";
import { Hint } from "@/components/hint";
import { PageTitle, Panel, Tile } from "@/components/panel";
import MyAccountForm from "@/components/my-account-form";
import RequestButton from "@/components/request-button";
import SellButton from "@/components/sell-button";
import { buttonVariants } from "@/components/ui/button";
import { getAccounts, getBacktests, getModelVersions, getMoney, getOpenTrades, getPerformance, kairosMain, myAccount } from "@/lib/data";
import { coin, dateOnly, dateTime, money, pct, price, riskX, signedPct } from "@/lib/format";
import type { TermKey } from "@/lib/glossary";
import { isFuture } from "@/lib/time";
import type { Account, BacktestRun, Currency, Metrics, Trade } from "@/lib/types";

import { toggleAccount } from "../actions";

export const metadata = { title: "Practice · Kairos" };

function Label({ text, term }: { text: string; term: TermKey }) {
  return (
    <span className="inline-flex items-center">
      {text}
      <Hint term={term} />
    </span>
  );
}

function BacktestResults({ run, startUsd, currency, rate }: { run: BacktestRun; startUsd: number; currency: "USD" | "IDR"; rate: number }) {
  const b = run.metrics;
  const x = b.metrics ?? { trades: 0 };
  const ret = x.total_return ?? 0;
  const bh = b.buy_and_hold?.total_return ?? null;
  const proven = b.edge_status === "proven";
  const curve = [{ time: b.period?.start ?? run.created_at, equity: 1 }, ...(run.equity_curve ?? [])];
  const bhCoins = b.buy_and_hold?.per_coin ?? {};

  return (
    <div className="flex flex-col gap-4">
      <div
        className={`flex flex-col gap-1 rounded-xl border px-4 py-3 text-sm ${proven ? "border-up/30 bg-up/5" : "border-gold/30 bg-gold/5"}`}
      >
        <span className="font-medium">{proven ? "It worked on past prices" : "Not proven yet"}</span>
        <span className="text-muted-foreground">
          To count as proven, the test needs at least 30 trades, an average result above 0, and more profit than just holding
          the coins, all after fees.
        </span>
      </div>

      <p className="text-sm text-muted-foreground">
        Tested on {dateOnly(b.period?.start)} to {dateOnly(b.period?.end)} with {(b.symbols ?? []).map(coin).join(", ")}, fees
        included. Run {dateTime(run.created_at)}.
      </p>

      <p className="rounded-lg bg-raised px-3 py-2.5 text-sm">
        Starting with <span className="num">{money(startUsd, currency, rate)}</span>, following the calls would have ended at{" "}
        <span className={`num ${ret >= 0 ? "text-up" : "text-down"}`}>{money(startUsd * (1 + ret), currency, rate)}</span>
        {bh != null && (
          <>
            . Just holding the same coins would have ended at <span className="num">{money(startUsd * (1 + bh), currency, rate)}</span>
          </>
        )}
        . Past results don&apos;t promise future ones.
      </p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Trades" value={x.trades} sub={`${pct(x.win_rate, 0)} made money`} />
        <Tile
          label={<Label text="Average result" term="avgResult" />}
          value={riskX(x.expectancy_r)}
          tone={(x.expectancy_r ?? 0) > 0 ? "up" : "down"}
          sub={x.expectancy_ci ? `Likely between ${riskX(x.expectancy_ci[0])} and ${riskX(x.expectancy_ci[1])}` : "Too few trades to say more"}
        />
        <Tile
          label="Total profit or loss"
          value={signedPct(ret)}
          tone={ret > 0 ? "up" : ret < 0 ? "down" : undefined}
          sub={bh != null ? `Just holding: ${signedPct(bh)}` : undefined}
        />
        <Tile
          label={<Label text="Biggest drop" term="biggestDrop" />}
          value={x.max_drawdown ? `-${pct(x.max_drawdown)}` : "0%"}
          sub={b.buy_and_hold ? `Just holding: -${pct(b.buy_and_hold.max_drawdown)}` : undefined}
        />
        <Tile
          label={<Label text="Won ÷ lost" term="moneyRatio" />}
          value={x.profit_factor != null ? x.profit_factor.toFixed(2) : "n/a"}
          sub="Above 1 means profit"
        />
        <Tile label={<Label text="Losses in a row" term="streak" />} value={x.longest_losing_streak ?? 0} sub="the most at once" />
        <Tile
          label={<Label text="DUMP warnings right" term="dumpRight" />}
          value={b.dump?.accuracy != null ? pct(b.dump.accuracy, 0) : "n/a"}
          sub={`${b.dump?.warnings ?? 0} warnings`}
        />
        <Tile
          label={<Label text="Targets reached" term="target" />}
          value={
            <span className="flex gap-2 text-base">
              {(x.tp_hit_rates ?? []).map((r, i) => (
                <span key={i} className="flex flex-col items-center">
                  <span className="text-[10px] text-muted-foreground">T{i + 1}</span>
                  {pct(r, 0)}
                </span>
              ))}
            </span>
          }
        />
      </div>

      <EquityLoader points={curve} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-x-auto">
          <h3 className="mb-2 text-xs text-muted-foreground">By coin</h3>
          <table className="num w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="pb-2 font-normal">Coin</th>
                <th className="pb-2 text-right font-normal">Trades</th>
                <th className="pb-2 text-right font-normal">Average result</th>
                <th className="pb-2 text-right font-normal">Profit</th>
                <th className="pb-2 text-right font-normal">Just holding</th>
              </tr>
            </thead>
            <tbody className="[&_td]:py-1.5">
              {Object.entries(b.per_coin ?? {}).map(([s, m]) => (
                <tr key={s} className="border-t border-border">
                  <td className="font-sans">{coin(s)}</td>
                  <td className="text-right">{m.trades}</td>
                  <td className="text-right">{m.trades ? riskX(m.expectancy_r) : "n/a"}</td>
                  <td className="text-right">{m.trades ? signedPct(m.total_return) : "n/a"}</td>
                  <td className="text-right text-muted-foreground">{bhCoins[s] != null ? signedPct(bhCoins[s]) : "n/a"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto">
          <h3 className="mb-2 flex items-center text-xs text-muted-foreground">
            Are Kairos&apos;s chances honest? <Hint term="honestChances" />
          </h3>
          <table className="num w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="pb-2 font-normal">Kairos said</th>
                <th className="pb-2 text-right font-normal">Times</th>
                <th className="pb-2 text-right font-normal">Average said</th>
                <th className="pb-2 text-right font-normal">Really went up</th>
              </tr>
            </thead>
            <tbody className="[&_td]:py-1.5">
              {(b.calibration ?? []).map((c) => (
                <tr key={c.bucket} className="border-t border-border">
                  <td>{c.bucket.split("-").map((v) => `${Math.round(Number(v) * 100)}%`).join(" to ")}</td>
                  <td className="text-right">{c.n.toLocaleString("en-US")}</td>
                  <td className="text-right">{pct(c.predicted)}</td>
                  <td className="text-right">{pct(c.actual_up)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function MyPractice({ acc, open, currency, rate }: { acc: Account; open: Trade[]; currency: Currency; rate: number }) {
  const value = acc.start_balance_usd * acc.equity_multiplier;
  const ret = acc.equity_multiplier - 1;
  const free = Math.max(0, 1 - open.reduce((s, t) => s + t.size_pct, 0)) * value;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
        <div className="flex flex-col">
          <span className="num text-2xl font-medium">{money(value, currency, rate)}</span>
          <span className="text-xs text-muted-foreground">
            started with <span className="num">{money(acc.start_balance_usd, currency, rate)}</span> on {dateOnly(acc.start_at)}
          </span>
        </div>
        <span className={`num text-sm ${ret > 0 ? "text-up" : ret < 0 ? "text-down" : "text-muted-foreground"}`}>{signedPct(ret)}</span>
        <span className="text-xs text-muted-foreground">
          <span className="num">{money(free, currency, rate)}</span> free to use
        </span>
      </div>
      {open.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No open trades. Press &quot;New trade&quot;, or &quot;Trade it myself&quot; on any coin&apos;s report.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="num w-full min-w-[620px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="pb-2 font-normal">Coin</th>
                <th className="pb-2 font-normal">Bought</th>
                <th className="pb-2 text-right font-normal">Buy price</th>
                <th className="pb-2 text-right font-normal">Stop loss</th>
                <th className="pb-2 text-right font-normal">Targets reached</th>
                <th className="pb-2 text-right font-normal">
                  <span className="inline-flex items-center">
                    Sell <Hint term="sellNow" />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="[&_td]:py-2">
              {open.map((t) => (
                <tr key={t.id} className="border-t border-border">
                  <td className="font-sans">
                    <Link href={`/trades/${t.id}`} className="hover:text-gold">
                      {coin(t.symbol)}
                    </Link>
                  </td>
                  <td className="text-muted-foreground">{dateTime(t.opened_at)}</td>
                  <td className="text-right">{price(t.entry, currency, rate)}</td>
                  <td className="text-right">{price(t.stop, currency, rate)}</td>
                  <td className="text-right">
                    {t.tp_hits.slice(0, t.tps.length).filter(Boolean).length} of {t.tps.length}
                  </td>
                  <td>
                    <div className="flex justify-end">
                      <SellButton id={t.id} requested={!!t.close_requested_at} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Link href={`/performance?account=${acc.id}`} className="self-start text-xs text-gold hover:underline">
        All my results
      </Link>
    </div>
  );
}

function VersusRow({ label, you, kairos }: { label: string; you: string; kairos: string }) {
  return (
    <tr className="border-t border-border">
      <td className="font-sans text-muted-foreground">{label}</td>
      <td className="text-right">{you}</td>
      <td className="text-right">{kairos}</td>
    </tr>
  );
}

function Versus({ you, kairos }: { you: Metrics; kairos: Metrics }) {
  const n = (x: Metrics) => x.trades ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <table className="num w-full max-w-lg text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="pb-2 font-normal" />
            <th className="pb-2 text-right font-normal">You</th>
            <th className="pb-2 text-right font-normal">Kairos</th>
          </tr>
        </thead>
        <tbody className="[&_td]:py-1.5">
          <VersusRow label="Finished trades" you={String(n(you))} kairos={String(n(kairos))} />
          <VersusRow
            label="Made money"
            you={n(you) ? pct(you.win_rate, 0) : "n/a"}
            kairos={n(kairos) ? pct(kairos.win_rate, 0) : "n/a"}
          />
          <VersusRow label="Average result" you={n(you) ? riskX(you.expectancy_r) : "n/a"} kairos={n(kairos) ? riskX(kairos.expectancy_r) : "n/a"} />
          <VersusRow label="Total profit or loss" you={signedPct(you.total_return ?? 0)} kairos={signedPct(kairos.total_return ?? 0)} />
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        Wait for at least 30 finished trades each before deciding who is better. Before that, it is mostly luck.
      </p>
    </div>
  );
}

export default async function PaperPage() {
  const [accounts, m, backtests, models] = await Promise.all([getAccounts(), getMoney(), getBacktests(6), getModelVersions()]);
  const main = kairosMain(accounts);
  const mine = myAccount(accounts);
  const kairosAccounts = accounts.filter((a) => a.kind !== "manual");
  const latest = backtests[0] ?? null;
  const [myOpen, mySnap, mainSnap] = await Promise.all([
    mine ? getOpenTrades(mine.id) : Promise.resolve([]),
    mine ? getPerformance(mine.id) : Promise.resolve(null),
    main ? getPerformance(main.id) : Promise.resolve(null),
  ]);

  return (
    <>
      <PageTitle
        title="Practice trading"
        sub={
          <span className="inline-flex items-center">
            Pretend money only. Trade by yourself, and watch Kairos trade by itself. Nothing here touches real money.
            <Hint term="practice" />
          </span>
        }
      />

      <Panel
        title={<Label text="My practice trades" term="myPractice" />}
        action={
          mine && (
            <Link href="/paper/new" className={buttonVariants({ size: "lg" })}>
              New trade
            </Link>
          )
        }
      >
        {mine ? (
          <MyPractice acc={mine} open={myOpen} currency={m.currency} rate={m.rate} />
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Practice trading by yourself. Pick a coin, use Kairos&apos;s stop loss and targets or set your own, and see how you
              do. Your results stay separate from Kairos&apos;s, so you can compare.
            </p>
            <MyAccountForm currency={m.currency} />
          </div>
        )}
      </Panel>

      {mine && main && (
        <Panel title="You vs Kairos" className="mt-4">
          <Versus you={mySnap?.metrics ?? { trades: 0 }} kairos={mainSnap?.metrics ?? { trades: 0 }} />
        </Panel>
      )}

      <h2 className="mt-8 mb-3 text-sm font-medium text-muted-foreground">Kairos&apos;s practice accounts</h2>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {kairosAccounts.map((a) => {
          const value = a.start_balance_usd * a.equity_multiplier;
          const ret = a.equity_multiplier - 1;
          const cooling = isFuture(a.paused_until);
          return (
            <div key={a.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col">
                  <span className="font-medium">{a.name}</span>
                  <span className="text-xs text-muted-foreground">Since {dateOnly(a.start_at)}</span>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-xs ${
                    a.status === "paused" ? "bg-raised text-muted-foreground" : cooling ? "bg-gold/10 text-gold" : "bg-up/10 text-up"
                  }`}
                >
                  {a.status === "paused" ? "Paused by you" : cooling ? "Taking a break" : "Active"}
                </span>
              </div>
              <div className="flex items-end justify-between">
                <div className="flex flex-col">
                  <span className="num text-2xl font-medium">{money(value, m.currency, m.rate)}</span>
                  <span className="text-xs text-muted-foreground">
                    started with <span className="num">{money(a.start_balance_usd, m.currency, m.rate)}</span>
                  </span>
                </div>
                <span className={`num text-sm ${ret > 0 ? "text-up" : ret < 0 ? "text-down" : "text-muted-foreground"}`}>{signedPct(ret)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center">
                  Risks {pct(a.risk_pct, 1)} per trade
                  <Hint term="risk" />
                  {cooling && ` · until ${dateTime(a.paused_until)}`}
                </span>
                <form action={toggleAccount}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="status" value={a.status} />
                  <button type="submit" className="hover:text-foreground">
                    {a.status === "active" ? "Pause" : "Resume"}
                  </button>
                </form>
              </div>
            </div>
          );
        })}
        {kairosAccounts.length === 0 && (
          <p className="text-sm text-muted-foreground">No practice account yet. Kairos makes one called Main on its next run.</p>
        )}
      </div>

      <Panel title="Add another account for Kairos" className="mt-4">
        <AccountForm currency={m.currency} />
        <p className="mt-3 text-xs text-muted-foreground">
          Try a different amount or risk. Every account follows the same calls, starting from the next PUMP.
        </p>
      </Panel>

      <Panel
        title={<Label text="Test on past prices" term="backtest" />}
        className="mt-4"
        action={<RequestButton kind="backtest" label="Run a test" variant="outline" />}
      >
        {latest ? (
          <BacktestResults run={latest} startUsd={main?.start_balance_usd ?? 1000} currency={m.currency} rate={m.rate} />
        ) : (
          <p className="text-sm text-muted-foreground">No test yet. Run one to see how Kairos would have done in past years.</p>
        )}
        {backtests.length > 1 && (
          <div className="mt-6 overflow-x-auto">
            <h3 className="mb-2 text-xs text-muted-foreground">Earlier tests</h3>
            <table className="num w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">When</th>
                  <th className="pb-2 font-normal">Started by</th>
                  <th className="pb-2 text-right font-normal">Trades</th>
                  <th className="pb-2 text-right font-normal">Average result</th>
                  <th className="pb-2 text-right font-normal">Profit</th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-1.5">
                {backtests.slice(1).map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="text-muted-foreground">{dateTime(r.created_at)}</td>
                    <td className="font-sans text-muted-foreground">{r.params?.source === "retrain" ? "Weekly update" : "You"}</td>
                    <td className="text-right">{r.metrics?.metrics?.trades ?? 0}</td>
                    <td className="text-right">{riskX(r.metrics?.metrics?.expectancy_r)}</td>
                    <td className="text-right">{signedPct(r.metrics?.metrics?.total_return)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Kairos versions" className="mt-4">
        {models.length === 0 ? (
          <p className="text-sm text-muted-foreground">No version yet. Kairos learns its first one on Monday.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">Version</th>
                  <th className="pb-2 font-normal">Status</th>
                  <th className="pb-2 text-right font-normal">Test trades</th>
                  <th className="pb-2 text-right font-normal">Average result</th>
                  <th className="pb-2 text-right font-normal">Proven?</th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-1.5">
                {models.map((v) => (
                  <tr key={v.id} className="border-t border-border">
                    <td>{v.version}</td>
                    <td className="font-sans">{v.active ? <span className="text-gold">In use</span> : <span className="text-muted-foreground">Old</span>}</td>
                    <td className="text-right">{v.metrics?.metrics?.trades ?? "n/a"}</td>
                    <td className="text-right">{riskX(v.metrics?.metrics?.expectancy_r)}</td>
                    <td className="text-right font-sans">{v.edge_status === "proven" ? <span className="text-up">Yes</span> : "Not yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Every Monday, Kairos re-learns from the newest prices and makes a new version.</p>
      </Panel>
    </>
  );
}
