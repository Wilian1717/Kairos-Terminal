import Link from "next/link";
import { notFound } from "next/navigation";

import { CALL_MEANING, CallBadge } from "@/components/call-badge";
import ChartLoader from "@/components/chart/chart-loader";
import type { ChartMarker } from "@/components/chart/price-chart";
import CheckStatus from "@/components/check-status";
import { CoinIcon } from "@/components/coin-icon";
import { Hint } from "@/components/hint";
import { KairosCheckHeader, KairosNotes, KairosWhy } from "@/components/kairos-check";
import { NewsWatchPanel } from "@/components/news-watch";
import OpenTradesLive from "@/components/open-trades-live";
import { PageTitle, Panel, Tile } from "@/components/panel";
import { SimpleAnswer } from "@/components/simple-answer";
import { PlanLine, TradeTimeline } from "@/components/trade-story";
import { buttonVariants } from "@/components/ui/button";
import { checkState } from "@/lib/checks";
import {
  getAccounts,
  getActiveModel,
  getLatestReports,
  getMoney,
  getNews,
  getSettings,
  getSnapshots,
  getTrade,
  getTrades,
  getWatchedNews,
} from "@/lib/data";
import { coin, dateTime, duration, money, pct, price, signedMoney, signedPct, timeAgo } from "@/lib/format";
import { plainWord } from "@/lib/glossary";
import { chartEndAfter, nowMs } from "@/lib/time";
import { tradeMoney } from "@/lib/trade-math";
import type { Currency, KairosAtEntry, Level, Report, Trade } from "@/lib/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXIT: Record<string, string> = {
  stop: "The price fell to the stop loss, so everything was sold.",
  breakeven: "Target 1 was reached, then the price came back down to the buy price and the rest was sold there.",
  tp5: "Every target was reached.",
  time: "Three days passed, so whatever was left was sold.",
  manual: "You pressed Sell now, so everything left was sold at the price of that moment.",
};

// Cause tags are set by rules in code (spec 10); these are their plain words
const CAUSE: Record<string, string> = {
  btc_dump: "Bitcoin fell 2% or more",
  btc_pump: "Bitcoin rose 2% or more",
  bad_news: "Bad news came out",
  good_news: "Good news came out",
  against_trend: "Bought while the long-term trend was down",
  stop_too_tight: "The stop loss was very close",
  late_entry: "Bought after the price had already jumped",
  low_volume: "Few people were trading",
};

const FILL: Record<string, string> = {
  stop: "Stop",
  breakeven: "Buy price",
  time: "3 days",
  manual: "You sold",
};

type Money = { currency: Currency; rate: number };

/** For your own trades: Kairos's stop loss and targets at the moment you bought. */
function KairosPlanNote({ k, trade, m }: { k: KairosAtEntry | null; trade: Trade; m: Money }) {
  const plan = k?.plan ?? (k?.call === "PUMP" && k.stop != null ? { stop: k.stop, tps: k.tps } : null);
  if (!plan) return null;
  const list = (tps: number[]) => tps.map((p) => price(p, m.currency, m.rate)).join(", ");
  return (
    <p className="rounded-lg bg-raised px-3 py-2 text-xs text-muted-foreground">
      Kairos&apos;s plan {k?.replanned ? "(its rules applied to your buy price)" : "at that moment"}: stop loss{" "}
      <span className="num">{price(plan.stop, m.currency, m.rate)}</span>, targets{" "}
      <span className="num">{list(plan.tps)}</span>.
      {Math.abs(plan.stop / trade.stop - 1) < 0.001 ? " You used the same stop loss." : " You chose your own stop loss."}
    </p>
  );
}

/** "3 h before you bought", measured from the buy time, not from now. */
function checkedBefore(checked: string, bought: string): string {
  const gap = timeAgo(checked, new Date(bought).getTime());
  return gap === "just now" ? "just before you bought" : `${gap.replace(" ago", "")} before you bought`;
}

/** What Kairos's newest answer means for a trade that is already open. */
function forThisTrade(r: Report, trade: Trade, m: Money): { label: string; text: string } {
  const name = coin(trade.symbol);
  // After target 1 the stop loss sits at the buy price (same as on the trade card)
  const stop = price(trade.tp_hits[0] ? Math.max(trade.stop, trade.entry) : trade.stop, m.currency, m.rate);
  if (trade.source !== "manual") {
    return {
      label: "For Kairos's trade:",
      text: `A new answer never changes a trade that is already open. Its stop loss (${stop}) and targets stay the same.`,
    };
  }
  const label = "For your trade:";
  if (trade.close_requested_at) return { label, text: "You pressed Sell now, so this trade is being sold at the price of that moment." };
  if (r.low_liquidity || (r.call === "SKIP" && !r.news_brake)) {
    return { label, text: `Nothing changes. Your stop loss (${stop}) and targets keep working, checked every hour.` };
  }
  if (r.call === "PUMP") {
    return { label, text: `You already own ${name}, so there is nothing new to buy. Your stop loss (${stop}) and targets stay as you set them.` };
  }
  const why = r.call === "DUMP" ? "Be careful." : "Big bad news can push the price down fast.";
  return {
    label,
    text: `${why} If the price falls to ${stop}, your stop loss sells everything. If you would rather not wait, Sell now sells everything at the price of that moment. A new answer never sells anything by itself.`,
  };
}

interface Headline {
  title: string;
  published_at: string | null;
  sentiment?: number | null;
  importance?: number | null;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function Headlines({ items }: { items: Headline[] }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">No news.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((h, i) => {
        const s = h.sentiment ?? null;
        return (
          <li key={i} className="flex gap-2.5 text-sm">
            <span
              className={`mt-1.5 size-1.5 shrink-0 rounded-full ${
                s == null ? "bg-border" : s > 0.2 ? "bg-up" : s < -0.2 ? "bg-down" : "bg-muted-foreground"
              }`}
            />
            <div className="flex flex-col">
              <span>{h.title}</span>
              <span className="text-xs text-muted-foreground">{dateTime(h.published_at)}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default async function TradePage({ params }: PageProps<"/trades/[id]">) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const trade = await getTrade(id);
  if (!trade) notFound();
  const [snaps, m, accounts, siblings, settings, reports, model] = await Promise.all([
    getSnapshots(id),
    getMoney(),
    getAccounts(),
    getTrades(trade.account_id, 1000),
    getSettings(),
    getLatestReports(),
    getActiveModel(),
  ]);
  const account = accounts.find((a) => a.id === trade.account_id);
  const tm = tradeMoney(siblings, account?.start_balance_usd ?? 1000).get(trade.id);
  const invested = tm?.invested ?? 0;
  const profit = tm?.profit ?? null;
  const entry = snaps.find((s) => s.kind === "entry")?.data ?? {};
  const exit = snaps.find((s) => s.kind === "exit")?.data ?? null;
  const updates = snaps.filter((s) => s.kind === "update");
  const closed = trade.status === "closed";
  const tags = (entry.tags ?? {}) as Record<string, string>;
  const levels = (entry.levels ?? {}) as { supports?: Level[]; resistances?: Level[] };
  const stopPct = (1 - trade.stop / trade.entry) * 100;
  const name = coin(trade.symbol);

  // Show the trade and a day after it; open trades follow the live price
  const end = closed && trade.closed_at ? chartEndAfter(trade.closed_at) : undefined;
  const markers: ChartMarker[] = trade.fills.map((f) => ({
    time: Math.floor(new Date(f.time).getTime() / 1000),
    kind: f.kind === "entry" ? "PUMP" : "fill",
    color: f.kind === "entry" ? "#4C8DF6" : f.kind.startsWith("tp") ? "#26A69A" : f.kind === "stop" ? "#EF5350" : "#8A8A8F",
    text: f.kind === "entry" ? undefined : f.kind.startsWith("tp") ? `T${f.kind.replace("tp", "")}` : (FILL[f.kind] ?? f.kind),
  }));
  const win = (trade.r_multiple ?? 0) > 0;
  const mine = trade.source === "manual";
  // For your own trades: what Kairos said about this coin when you bought
  const kairos = (entry.kairos ?? null) as KairosAtEntry | null;
  // A "buy at a price" order that turned into this trade
  const order = (entry.order ?? null) as { placed_at: string; limit_price: number } | null;

  // Kairos's newest check on this coin, for the analyzer next to an open trade
  const rep = closed ? null : (reports.find((r) => r.symbol === trade.symbol) ?? null);
  const [news, watched] = await Promise.all([
    rep ? getNews(rep.id) : [],
    closed ? [] : getWatchedNews(trade.symbol, trade.opened_at),
  ]);
  const renderedAt = nowMs();
  const starred = settings.watchlist.includes(trade.symbol);
  const check = checkState(rep, trade.symbol, renderedAt, starred);

  const title = (
    <PageTitle
      title={
        <span className="flex items-center gap-2.5">
          <CoinIcon symbol={trade.symbol} size={28} />
          {mine ? `My ${name} practice trade` : `${name} practice trade`}
        </span>
      }
      sub={
        <>
          {mine ? (trade.entry_kind === "limit" ? "Bought at your price" : "You bought") : "Kairos bought"} {dateTime(trade.opened_at)}
          {closed ? ` · finished ${dateTime(trade.closed_at)}` : " · still open"} ·{" "}
          <Link href={mine ? "/practice" : "/kairos"} className="hover:text-foreground">
            {mine ? "Back to my practice" : "Back to Kairos trades"}
          </Link>
        </>
      }
      action={
        (closed || !mine) && (
          <Link href={`/practice/new?s=${trade.symbol}`} className={buttonVariants({ variant: "outline", size: "lg" })}>
            {mine ? `Trade ${name} again` : `Trade ${name} myself`}
          </Link>
        )
      }
    />
  );

  const chart = (
    <Panel className="min-w-0">
      <ChartLoader
        symbol={trade.symbol}
        currency={m.currency}
        rate={m.rate}
        defaultInterval="1h"
        endTime={end}
        live={!closed}
        markers={markers}
        levels={{
          entry: trade.entry,
          stop: trade.stop,
          tps: trade.tps.map((p, i) => ({ n: i + 1, price: p, hit_rate: null })),
          supports: levels.supports?.map((l) => l.price) ?? [],
          resistances: levels.resistances?.map((l) => l.price) ?? [],
        }}
      />
    </Panel>
  );

  const steps = (
    <Panel title="Step by step">
      <div className="flex flex-col gap-4">
        <PlanLine trade={trade} m={m} />
        {mine && <KairosPlanNote k={kairos} trade={trade} m={m} />}
        <TradeTimeline trade={trade} invested={invested} m={m} order={order} />
        <p className="flex items-center text-xs text-muted-foreground">
          Prices and money include the exchange fee. <Hint term="fees" />
        </p>
      </div>
    </Panel>
  );

  const whenBought = (
    <Panel title={mine ? "When you bought" : "When it bought"}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {/* On a finished trade these two are in the tiles at the top */}
        {!closed && mine && (
          <>
            <dt className="text-muted-foreground">Kairos said</dt>
            <dd className="flex flex-col items-end gap-0.5 text-right">
              {kairos ? (
                <>
                  <CallBadge call={kairos.call} size="sm" />
                  <span className="text-xs text-muted-foreground">
                    {CALL_MEANING[kairos.call]}, checked {checkedBefore(kairos.created_at, trade.opened_at)}
                  </span>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">It hadn&apos;t checked this coin</span>
              )}
            </dd>
          </>
        )}
        {!closed && !mine && (
          <>
            <dt className="flex items-center text-muted-foreground">
              Confidence <Hint term="confidence" />
            </dt>
            <dd className="num text-right">{pct(trade.confidence, 0)}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Chance of going up</dt>
        <dd className="num text-right">{pct(num(entry.p_up), 0)}</dd>
        <dt className="flex items-center text-muted-foreground">
          Situation <Hint term="setup" />
        </dt>
        <dd className="text-right">{plainWord(tags.setup) || "n/a"}</dd>
        <dt className="text-muted-foreground">Coin&apos;s trend</dt>
        <dd className="text-right">{plainWord(tags.trend) || "n/a"}</dd>
        <dt className="flex items-center text-muted-foreground">
          Bitcoin&apos;s mood <Hint term="btcMood" />
        </dt>
        <dd className="text-right">{plainWord(tags.btc_mood) || "n/a"}</dd>
        <dt className="flex items-center text-muted-foreground">
          Stop loss <Hint term="stopLoss" />
        </dt>
        <dd className="num text-right">{stopPct.toFixed(1)}% below the buy price</dd>
        {!closed && (
          <>
            <dt className="text-muted-foreground">Money in</dt>
            <dd className="num text-right">
              {money(invested, m.currency, m.rate)} <span className="text-xs text-muted-foreground">({pct(trade.size_pct, 0)} of the account)</span>
            </dd>
          </>
        )}
      </dl>
      <h3 className="mt-4 mb-2 text-xs text-muted-foreground">{mine ? "News at that time" : "News Kairos saw"}</h3>
      <Headlines items={(entry.news as Headline[] | undefined) ?? []} />
    </Panel>
  );

  const hourly = (
    <Panel title="Hourly checks">
      {updates.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hourly checks yet.</p>
      ) : (
        <div className="max-h-80 overflow-y-auto">
          <table className="num w-full text-sm">
            <thead className="sticky top-0 bg-card">
              <tr className="text-left text-xs text-muted-foreground">
                <th className="pb-2 font-normal">When</th>
                <th className="pb-2 text-right font-normal">Price</th>
                <th className="pb-2 text-right font-normal">Bitcoin</th>
                <th className="pb-2 text-right font-normal">New news</th>
              </tr>
            </thead>
            <tbody className="[&_td]:py-1.5">
              {[...updates].reverse().map((u) => (
                <tr key={u.id} className="border-t border-border">
                  <td className="text-muted-foreground">{timeAgo(u.taken_at)}</td>
                  <td className="text-right">{price(num(u.data.price), m.currency, m.rate)}</td>
                  <td className="text-right">{signedPct(num(u.data.btc_move), 1)}</td>
                  <td className="text-right">{((u.data.headlines as Headline[] | undefined) ?? []).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );

  if (!closed) {
    // An open trade: one screen for the coin, like an exchange app. The live price and
    // chart, the trade itself, and Kairos's newest check with its Analyze button.
    // Wide screens: the chart with the story under it on the left, the trade and Kairos on
    // the right. Phones: the trade and Kairos's check come right after the chart.
    // The last row is 1fr, so a taller right column never opens gaps on the left.
    return (
      <>
        {title}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px] xl:grid-rows-[auto_auto_1fr] xl:items-start">
          <div className="min-w-0 xl:col-start-1 xl:row-start-1">{chart}</div>
          <div className="flex min-w-0 flex-col gap-4 xl:col-start-2 xl:row-span-3 xl:row-start-1">
            <OpenTradesLive trades={[trade]} invested={{ [trade.id]: invested }} currency={m.currency} rate={m.rate} canSell={mine} single />
            <NewsWatchPanel symbol={trade.symbol} items={watched} mine={mine} />
            <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 md:p-5">
              <KairosCheckHeader symbol={trade.symbol} rep={rep} starred={starred} check={check} m={m} renderedAt={renderedAt} />
              <CheckStatus symbol={trade.symbol} check={check} waitingForRegular={check.stale && check.autoAt > renderedAt} />
              {rep && (
                <SimpleAnswer r={rep} hours={rep.horizon_hours ?? 16} currency={m.currency} rate={m.rate} todo={forThisTrade(rep, trade, m)} />
              )}
              <KairosNotes symbol={trade.symbol} proven={model?.edge_status === "proven"} />
            </section>
            <KairosWhy symbol={trade.symbol} rep={rep} news={news} />
          </div>
          <div className="min-w-0 xl:col-start-1 xl:row-start-2">{steps}</div>
          <div className="grid min-w-0 gap-4 lg:grid-cols-2 xl:col-start-1 xl:row-start-3">
            {whenBought}
            {hourly}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {title}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          label="Profit or loss"
          value={signedMoney(profit, m.currency, m.rate)}
          tone={win ? "up" : "down"}
          sub={`${signedPct(trade.pnl_pct)} on the money used, after fees`}
        />
        <Tile label="Held for" value={trade.closed_at ? duration(trade.opened_at, trade.closed_at) : "n/a"} sub={`bought ${dateTime(trade.opened_at)}`} />
        {mine ? (
          <Tile
            label="Kairos said"
            value={kairos ? <CallBadge call={kairos.call} /> : "n/a"}
            sub={kairos ? `${CALL_MEANING[kairos.call]} (checked ${checkedBefore(kairos.created_at, trade.opened_at)})` : "Kairos hadn't checked this coin"}
          />
        ) : (
          <Tile
            label={
              <span className="inline-flex items-center">
                Confidence <Hint term="confidence" />
              </span>
            }
            value={pct(trade.confidence, 0)}
          />
        )}
        <Tile label="Money in" value={money(invested, m.currency, m.rate)} sub={`${pct(trade.size_pct, 0)} of the practice account`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        {chart}

        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Why it went this way">
            <div className="flex flex-col gap-3 text-sm leading-relaxed">
              <p className="font-medium">{EXIT[trade.exit_reason ?? ""] ?? "Finished."}</p>
              {trade.why_text ? <p>{trade.why_text}</p> : <p className="text-muted-foreground">No written explanation for this trade.</p>}
              {!!trade.cause_tags?.length && (
                <ul className="flex flex-wrap gap-1.5">
                  {trade.cause_tags.map((t) => (
                    <li key={t} className="rounded-md bg-raised px-2 py-1 text-xs">
                      {CAUSE[t] ?? plainWord(t)}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">Likely reasons, found by simple rules. Not proof.</p>
            </div>
          </Panel>
          {steps}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {whenBought}
        {hourly}
        <Panel title="When it finished">
          {exit ? (
            <>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Bitcoin during the trade</dt>
                <dd className="num text-right">{signedPct(num(exit.btc_move), 1)}</dd>
              </dl>
              <h3 className="mt-4 mb-2 text-xs text-muted-foreground">News during the trade</h3>
              <Headlines items={(exit.headlines as Headline[] | undefined) ?? []} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No details saved.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
