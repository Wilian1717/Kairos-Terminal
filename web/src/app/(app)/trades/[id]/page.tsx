import Link from "next/link";
import { notFound } from "next/navigation";

import type { ChartMarker } from "@/components/chart/price-chart";
import ChartLoader from "@/components/chart/chart-loader";
import { PageTitle, Panel, Tile } from "@/components/panel";
import { getMoney, getSnapshots, getTrade } from "@/lib/data";
import { coin, dateTime, pct, price, rMult, signedPct, timeAgo, words } from "@/lib/format";
import { chartEndAfter } from "@/lib/time";
import type { Level } from "@/lib/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXIT: Record<string, string> = {
  stop: "Stop loss hit",
  breakeven: "Closed at break-even after TP1",
  tp5: "All five targets hit",
  time: "Closed by the 72 hour time limit",
};

// Cause tags are set by rules in code (spec 10); these are their plain words
const CAUSE: Record<string, string> = {
  btc_dump: "BTC fell 2% or more",
  btc_pump: "BTC rose 2% or more",
  bad_news: "Bad news after entry",
  good_news: "Good news after entry",
  against_trend: "Bought below the 200 EMA",
  stop_too_tight: "Stop under 1 ATR",
  late_entry: "Late entry after a big move",
  low_volume: "Low volume at entry",
};

const FILL: Record<string, string> = { entry: "Buy", stop: "Stop", breakeven: "Break-even", time: "Time limit" };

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
  if (!items.length) return <p className="text-sm text-muted-foreground">No headlines.</p>;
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
  const [snaps, m] = await Promise.all([getSnapshots(id), getMoney()]);
  const entry = snaps.find((s) => s.kind === "entry")?.data ?? {};
  const exit = snaps.find((s) => s.kind === "exit")?.data ?? null;
  const updates = snaps.filter((s) => s.kind === "update");
  const closed = trade.status === "closed";
  const tags = (entry.tags ?? {}) as Record<string, string>;
  const levels = (entry.levels ?? {}) as { supports?: Level[]; resistances?: Level[] };

  // Show the trade and a day after it; open trades follow the live price
  const end = closed && trade.closed_at ? chartEndAfter(trade.closed_at) : undefined;
  const markers: ChartMarker[] = trade.fills.map((f) => ({
    time: Math.floor(new Date(f.time).getTime() / 1000),
    kind: f.kind === "entry" ? "PUMP" : "fill",
    color: f.kind === "entry" ? "#4C8DF6" : f.kind.startsWith("tp") ? "#26A69A" : f.kind === "stop" ? "#EF5350" : "#8A8A8F",
    text: f.kind === "entry" ? undefined : (FILL[f.kind] ?? f.kind.toUpperCase()),
  }));
  const win = (trade.r_multiple ?? 0) > 0;

  return (
    <>
      <PageTitle
        title={`${coin(trade.symbol)} paper trade`}
        sub={
          <>
            Opened {dateTime(trade.opened_at)}
            {closed ? ` · closed ${dateTime(trade.closed_at)}` : " · still open"} ·{" "}
            <Link href="/performance" className="hover:text-foreground">
              Back to performance
            </Link>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Result" value={closed ? rMult(trade.r_multiple) : "Open"} tone={closed ? (win ? "up" : "down") : undefined} />
        <Tile label="Profit after fees" value={closed ? signedPct(trade.pnl_pct) : "n/a"} sub="on the money in this trade" />
        <Tile label="Confidence" value={pct(trade.confidence, 0)} />
        <Tile label="Position size" value={pct(trade.size_pct, 0)} sub="of the account" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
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

        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Why it went this way">
            {closed ? (
              <div className="flex flex-col gap-3 text-sm leading-relaxed">
                <p className="font-medium">{EXIT[trade.exit_reason ?? ""] ?? "Closed"}</p>
                {trade.why_text ? <p>{trade.why_text}</p> : <p className="text-muted-foreground">No AI text for this trade.</p>}
                {!!trade.cause_tags?.length && (
                  <ul className="flex flex-wrap gap-1.5">
                    {trade.cause_tags.map((t) => (
                      <li key={t} className="rounded-md bg-raised px-2 py-1 text-xs">
                        {CAUSE[t] ?? words(t)}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">Likely causes, from rules in code. Not proof.</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">The explanation is written when the trade closes.</p>
            )}
          </Panel>

          <Panel title="Fills">
            <table className="num w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">Time</th>
                  <th className="pb-2 font-normal">What</th>
                  <th className="pb-2 text-right font-normal">Price</th>
                  <th className="pb-2 text-right font-normal">Part</th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-1.5">
                {trade.fills.map((f, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="text-muted-foreground">{dateTime(f.time)}</td>
                    <td>{FILL[f.kind] ?? f.kind.toUpperCase()}</td>
                    <td className="text-right">{price(f.price, m.currency, m.rate)}</td>
                    <td className="text-right">{pct(f.frac, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">Prices include 0.05% slippage. Each fill pays a 0.1% fee.</p>
          </Panel>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="At entry">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Chance up</dt>
            <dd className="num text-right">{pct(num(entry.p_up), 0)}</dd>
            <dt className="text-muted-foreground">Setup</dt>
            <dd className="text-right">{words(tags.setup) || "n/a"}</dd>
            <dt className="text-muted-foreground">Trend</dt>
            <dd className="text-right">{words(tags.trend) || "n/a"}</dd>
            <dt className="text-muted-foreground">BTC mood</dt>
            <dd className="text-right">{words(tags.btc_mood) || "n/a"}</dd>
            <dt className="text-muted-foreground">Stop distance</dt>
            <dd className="num text-right">{num(entry.stop_atr) != null ? `${num(entry.stop_atr)!.toFixed(2)} ATR` : "n/a"}</dd>
          </dl>
          <h3 className="mt-4 mb-2 text-xs text-muted-foreground">News seen at entry</h3>
          <Headlines items={(entry.news as Headline[] | undefined) ?? []} />
        </Panel>

        <Panel title="While open">
          {updates.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hourly checks yet.</p>
          ) : (
            <div className="max-h-80 overflow-y-auto">
              <table className="num w-full text-sm">
                <thead className="sticky top-0 bg-card">
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="pb-2 font-normal">Time</th>
                    <th className="pb-2 text-right font-normal">Price</th>
                    <th className="pb-2 text-right font-normal">BTC</th>
                    <th className="pb-2 text-right font-normal">News</th>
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

        <Panel title="At exit">
          {exit ? (
            <>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">BTC during the trade</dt>
                <dd className="num text-right">{signedPct(num(exit.btc_move), 1)}</dd>
              </dl>
              <h3 className="mt-4 mb-2 text-xs text-muted-foreground">Headlines during the trade</h3>
              <Headlines items={(exit.headlines as Headline[] | undefined) ?? []} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Not closed yet.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
