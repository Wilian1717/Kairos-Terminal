"use client";

import { ChevronRight, CircleAlert, CircleCheck, History, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { CallBadge } from "@/components/call-badge";
import { CoinIcon } from "@/components/coin-icon";
import { Panel } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";
import { NEAR_STOP, NEAR_TARGET, type DashEvent, type Notice, type Tone } from "@/lib/dashboard";
import { coin, dateTime, money, price, signedMoney, signedPct, timeAgo } from "@/lib/format";
import { profitIfSoldNow } from "@/lib/trade-math";
import type { Call, Currency, Trade } from "@/lib/types";
import { useLastVisit } from "@/lib/use-last-visit";
import { useLivePrices, type Tick } from "@/lib/use-live-prices";

type Money = { currency: Currency; rate: number };

export interface OpenRow {
  trade: Trade;
  invested: number;
}

export interface FavRow {
  symbol: string;
  call: Call | null;
  lowLiquidity: boolean;
}

export interface DashboardProps {
  m: Money;
  now: number;
  mine: { value: number; start: number } | null;
  kairos: { value: number; start: number; finished: number; waiting: string } | null;
  open: OpenRow[];
  orders: { id: string; symbol: string; limit_price: number }[];
  notices: Notice[];
  events: DashEvent[];
  favorites: FavRow[];
  /** the hot coins panel, made on the server */
  hot: ReactNode;
}

const TONE_TEXT: Record<Tone, string> = { good: "text-up", bad: "text-down", warn: "text-gold", info: "text-muted-foreground" };
const TONE_DOT: Record<Tone, string> = { good: "bg-up", bad: "bg-down", warn: "bg-gold", info: "bg-muted-foreground" };
const TONE_ORDER: Tone[] = ["bad", "warn", "good", "info"];

/** The stop loss in force now: after target 1 it sits at the buy price. */
const stopNow = (t: Trade) => (t.tp_hits[0] ? Math.max(t.stop, t.entry) : t.stop);

function LinkTile({ href, label, value, sub, tone }: { href: string; label: string; value: ReactNode; sub: ReactNode; tone?: "up" | "down" }) {
  return (
    <Link href={href} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4 transition-colors hover:border-gold/40">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`num text-2xl font-medium ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : ""}`}>{value}</span>
      <span className="text-xs text-muted-foreground">{sub}</span>
    </Link>
  );
}

function Tiles({ mine, kairos, open, orders, ticks, m }: Pick<DashboardProps, "mine" | "kairos" | "open" | "orders" | "m"> & { ticks: Record<string, Tick> }) {
  const live = open.map((o) => {
    const p = ticks[o.trade.symbol]?.price;
    return p == null ? null : profitIfSoldNow(o.trade, o.invested, p);
  });
  const known = live.filter((x): x is number => x != null);
  const sum = known.reduce((a, b) => a + b, 0);
  const myRet = mine && mine.start ? mine.value / mine.start - 1 : 0;
  const kRet = kairos && kairos.start ? kairos.value / kairos.start - 1 : 0;
  const tone = (x: number) => (x > 0.00005 ? "up" : x < -0.00005 ? "down" : undefined);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {mine ? (
        <LinkTile
          href="/practice"
          label="My practice"
          value={money(mine.value, m.currency, m.rate)}
          sub={<span className={myRet ? TONE_TEXT[myRet > 0 ? "good" : "bad"] : ""}>{signedPct(myRet)} since you started</span>}
        />
      ) : (
        <LinkTile href="/practice" label="My practice" value="Not set up" sub="Start with pretend money to practice" />
      )}
      {kairos ? (
        <LinkTile
          href="/kairos"
          label="Kairos"
          value={money(kairos.value, m.currency, m.rate)}
          sub={kairos.finished ? `${signedPct(kRet)} · ${kairos.finished} finished ${kairos.finished === 1 ? "trade" : "trades"}` : "No trades yet: waiting for a clear PUMP"}
        />
      ) : (
        <LinkTile href="/kairos" label="Kairos" value="Not started" sub="Kairos makes its account on its next run" />
      )}
      <LinkTile
        href="/practice"
        label="Open trades"
        value={open.length}
        sub={
          !open.length ? (
            "Nothing open right now"
          ) : known.length ? (
            <span className={tone(sum) === "up" ? "text-up" : tone(sum) === "down" ? "text-down" : ""}>
              {signedMoney(sum, m.currency, m.rate)} if all sold now
            </span>
          ) : (
            "Loading live prices…"
          )
        }
      />
      <LinkTile
        href="/practice"
        label="Waiting orders"
        value={orders.length}
        sub={
          orders.length
            ? `${coin(orders[0].symbol)} at ${price(orders[0].limit_price, m.currency, m.rate)}${orders.length > 1 ? ` and ${orders.length - 1} more` : ""}`
            : "None. Set a buy price on a coin's page"
        }
      />
    </div>
  );
}

function ToneIcon({ tone }: { tone: Tone }) {
  const cls = `mt-0.5 size-4 shrink-0 ${TONE_TEXT[tone]}`;
  if (tone === "bad") return <CircleAlert className={cls} aria-hidden />;
  if (tone === "warn") return <TriangleAlert className={cls} aria-hidden />;
  if (tone === "good") return <CircleCheck className={cls} aria-hidden />;
  return <Info className={cls} aria-hidden />;
}

/** Your trades close to their stop loss or next target, from the live price. */
function liveNotices(open: OpenRow[], ticks: Record<string, Tick>, m: Money): Notice[] {
  const out: Notice[] = [];
  for (const { trade: t } of open) {
    const p = ticks[t.symbol]?.price;
    if (t.source !== "manual" || p == null || t.close_requested_at) continue;
    const href = `/trades/${t.id}`;
    const stop = stopNow(t);
    const toStop = p / stop - 1;
    if (toStop < 0)
      out.push({ key: `below-${t.id}`, tone: "bad", href, text: `Your ${coin(t.symbol)} is below its stop loss (${price(stop, m.currency, m.rate)}). The next trade check sells it.` });
    else if (toStop < NEAR_STOP)
      out.push({ key: `near-stop-${t.id}`, tone: "warn", href, text: `Your ${coin(t.symbol)} is only ${(toStop * 100).toFixed(1)}% above its stop loss (${price(stop, m.currency, m.rate)}).` });
    const next = t.tps.findIndex((_, i) => !t.tp_hits[i]);
    if (next >= 0) {
      const toTp = t.tps[next] / p - 1;
      if (toTp >= 0 && toTp < NEAR_TARGET)
        out.push({ key: `near-tp-${t.id}`, tone: "good", href, text: `Your ${coin(t.symbol)} is ${(toTp * 100).toFixed(1)}% away from target ${next + 1}.` });
    }
  }
  return out;
}

function Attention({ notices }: { notices: Notice[] }) {
  const list = [...notices].sort((a, b) => TONE_ORDER.indexOf(a.tone) - TONE_ORDER.indexOf(b.tone));
  return (
    <Panel title="Needs your attention">
      {list.length ? (
        <ul className="flex flex-col gap-1">
          {list.map((n) => {
            const body = (
              <>
                <ToneIcon tone={n.tone} />
                <span className="mr-auto">{n.text}</span>
                {n.href && <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
              </>
            );
            return (
              <li key={n.key}>
                {n.href ? (
                  <Link href={n.href} className="-mx-2 flex gap-2.5 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-raised">
                    {body}
                  </Link>
                ) : (
                  <span className="-mx-2 flex gap-2.5 px-2 py-2 text-sm">{body}</span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <CircleCheck className="size-4 text-up" aria-hidden /> All quiet. Nothing needs you right now.
        </p>
      )}
    </Panel>
  );
}

/** Where the price is between the stop loss (left) and the last target (right). */
function MiniBar({ trade, now }: { trade: Trade; now: number | null }) {
  const stop = stopNow(trade);
  const lo = Math.min(stop, now ?? stop);
  const hi = Math.max(trade.tps[trade.tps.length - 1] ?? trade.entry, now ?? 0);
  const at = (p: number) => `${Math.min(100, Math.max(0, ((p - lo) / (hi - lo || 1)) * 100))}%`;
  return (
    <div className="relative h-1.5 rounded-full bg-linear-to-r from-down/40 via-raised to-up/40" aria-hidden>
      <span className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-entry" style={{ left: at(trade.entry) }} />
      {trade.tps.map((tp, i) => (
        <span key={i} className={`absolute top-1/2 h-2 w-0.5 -translate-y-1/2 ${trade.tp_hits[i] ? "bg-up" : "bg-up/50"}`} style={{ left: at(tp) }} />
      ))}
      {now != null && (
        <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-foreground" style={{ left: at(now) }} />
      )}
    </div>
  );
}

function OpenTrades({ open, ticks, m, waiting }: { open: OpenRow[]; ticks: Record<string, Tick>; m: Money; waiting: string | null }) {
  return (
    <Panel
      title="Open trades"
      action={
        <Link href="/practice/new" className="text-xs text-gold hover:underline">
          Open a trade
        </Link>
      }
    >
      {open.length ? (
        <ul className="-mx-2 flex flex-col">
          {open.map(({ trade: t, invested }) => {
            const tick = ticks[t.symbol];
            const now = tick?.price ?? null;
            const pnl = now != null ? profitIfSoldNow(t, invested, now) : null;
            const hits = t.tp_hits.slice(0, t.tps.length).filter(Boolean).length;
            return (
              <li key={t.id}>
                <Link
                  href={`/trades/${t.id}`}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-lg px-2 py-2.5 transition-colors hover:bg-raised sm:grid-cols-[auto_9rem_minmax(0,1fr)_auto]"
                >
                  <CoinIcon symbol={t.symbol} size={28} />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-1.5 font-medium">
                      {coin(t.symbol)}
                      <span className={`rounded px-1.5 py-px text-[10px] font-normal ${t.source === "manual" ? "bg-entry/15 text-entry" : "bg-raised text-muted-foreground"}`}>
                        {t.source === "manual" ? "You" : "Kairos"}
                      </span>
                    </span>
                    <span className="num text-xs text-muted-foreground">{now == null ? "…" : price(now, m.currency, m.rate)}</span>
                  </span>
                  <span className="col-span-3 row-start-2 flex flex-col gap-1 sm:col-span-1 sm:col-start-3 sm:row-start-1">
                    <MiniBar trade={t} now={now} />
                    <span className="flex justify-between text-[10px] text-muted-foreground">
                      <span>Stop loss</span>
                      <span>
                        {hits} of {t.tps.length} targets
                      </span>
                    </span>
                  </span>
                  <span className="col-start-3 row-start-1 flex flex-col items-end sm:col-start-4">
                    <span className={`num text-sm font-medium ${pnl == null ? "" : pnl >= 0 ? "text-up" : "text-down"}`}>
                      {pnl == null ? "…" : signedMoney(pnl, m.currency, m.rate)}
                    </span>
                    <span className="num text-[11px] text-muted-foreground">
                      {pnl == null || !invested ? "if sold now" : signedPct(pnl / invested)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-3 text-sm text-muted-foreground">
          <p>
            Nothing open right now. To practice, open a coin from your favorites and buy it with pretend money. Kairos opens
            its own trades when a check says PUMP.
          </p>
          {waiting && <p className="rounded-lg bg-raised px-3 py-2.5">{waiting}</p>}
          <Link href="/practice/new" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Open a practice trade
          </Link>
        </div>
      )}
    </Panel>
  );
}

function Favorites({ rows, ticks, m }: { rows: FavRow[]; ticks: Record<string, Tick>; m: Money }) {
  return (
    <Panel title="Your favorites" action={<span className="text-xs text-muted-foreground">Tap a coin to trade it</span>}>
      <ul className="-mx-2 flex flex-col">
        {rows.map((r) => {
          const t = ticks[r.symbol];
          return (
            <li key={r.symbol}>
              <Link href={`/coin/${r.symbol}`} className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-raised">
                <CoinIcon symbol={r.symbol} size={24} />
                <span className="mr-auto text-sm font-medium">{coin(r.symbol)}</span>
                <span className="flex flex-col items-end">
                  <span className="num text-sm">{t ? price(t.price, m.currency, m.rate) : <span className="inline-block h-3.5 w-16 animate-pulse rounded bg-raised" />}</span>
                  <span className={`num text-[11px] ${t ? (t.change >= 0 ? "text-up" : "text-down") : "text-muted-foreground"}`}>
                    {t ? `${t.change >= 0 ? "+" : ""}${t.change.toFixed(2)}%` : ""}
                  </span>
                </span>
                <span className="flex w-16 justify-end">
                  {r.lowLiquidity ? (
                    <span className="text-[10px] text-muted-foreground" title="Traded less than $50M a day, so no call">
                      Too small
                    </span>
                  ) : (
                    <CallBadge call={r.call} size="sm" />
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** "Since your last visit": a one-line summary of what happened while you were away. */
function SinceLastVisit({ events, prev, m }: { events: DashEvent[]; prev: number | null; m: Money }) {
  if (prev == null) return null;
  const fresh = events.filter((e) => !e.quiet && new Date(e.at).getTime() > prev);
  if (!fresh.length) return null;
  const n = (kind: DashEvent["kind"]) => fresh.filter((e) => e.kind === kind);
  const finished = n("finished");
  const profit = finished.reduce((s, e) => s + (e.profit ?? 0), 0);
  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const parts = [
    finished.length && `${plural(finished.length, "trade", "trades")} finished (${signedMoney(profit, m.currency, m.rate)})`,
    n("target").length && `${plural(n("target").length, "target", "targets")} reached`,
    n("bought").length && `${plural(n("bought").length, "new trade", "new trades")}`,
    n("order").length && `${plural(n("order").length, "order", "orders")} ended`,
    n("check").length && `${plural(n("check").length, "check", "checks")} with a PUMP or DUMP call`,
    n("brake").length && `${plural(n("brake").length, "buy", "buys")} stopped by bad news`,
    n("news").length && `${plural(n("news").length, "news warning", "news warnings")} on coins in your trades`,
    n("learned").length && "Kairos re-learned",
  ].filter(Boolean);
  return (
    <div className="flex gap-3 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 text-sm">
      <History className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
      <p>
        <span className="font-medium">Since your last visit</span>
        <span className="text-muted-foreground"> ({dateTime(new Date(prev).toISOString())}): </span>
        {parts.join(" · ")}. The details are in Recent activity below.
      </p>
    </div>
  );
}

const SHOW = 8;

function Activity({ events, prev, now }: { events: DashEvent[]; prev: number | null; now: number }) {
  const [all, setAll] = useState(false);
  const list = all ? events : events.slice(0, SHOW);
  return (
    <Panel title="Recent activity" action={<span className="text-xs text-muted-foreground">last 7 days</span>}>
      {events.length ? (
        <>
          <ol className="flex flex-col">
            {list.map((e) => {
              const isNew = prev != null && !e.quiet && new Date(e.at).getTime() > prev;
              const body = (
                <>
                  <span className="num w-20 shrink-0 pt-px text-xs text-muted-foreground" title={dateTime(e.at)}>
                    {timeAgo(e.at, now)}
                  </span>
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${TONE_DOT[e.tone]}`} aria-hidden />
                  <span className={`mr-auto ${e.quiet ? "text-muted-foreground" : ""}`}>{e.text}</span>
                  {isNew && <span className="shrink-0 rounded bg-gold/15 px-1.5 py-px text-[10px] text-gold">New</span>}
                </>
              );
              return (
                <li key={e.key} className="border-t border-border first:border-t-0">
                  {e.href ? (
                    <Link href={e.href} className="-mx-2 flex items-start gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-raised">
                      {body}
                    </Link>
                  ) : (
                    <span className="-mx-2 flex items-start gap-3 px-2 py-2 text-sm">{body}</span>
                  )}
                </li>
              );
            })}
          </ol>
          {events.length > SHOW && (
            <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-xs text-gold hover:underline">
              {all ? "Show less" : `Show all ${events.length}`}
            </button>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nothing in the last 7 days yet. Kairos checks your favorites every 4 hours, and each check, buy and sale shows up
          here.
        </p>
      )}
    </Panel>
  );
}

/** The dashboard's live part: one price connection for every coin on it. */
export default function DashboardLive(p: DashboardProps) {
  const symbols = [...p.open.map((o) => o.trade.symbol), ...p.favorites.map((f) => f.symbol)];
  const ticks = useLivePrices(symbols);
  const prev = useLastVisit();
  const notices = [...p.notices, ...liveNotices(p.open, ticks, p.m)];
  return (
    <div className="flex flex-col gap-4">
      <SinceLastVisit events={p.events} prev={prev} m={p.m} />
      <Tiles mine={p.mine} kairos={p.kairos} open={p.open} orders={p.orders} ticks={ticks} m={p.m} />
      <Attention notices={notices} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <OpenTrades open={p.open} ticks={ticks} m={p.m} waiting={p.kairos && !p.kairos.finished ? p.kairos.waiting : null} />
        <Favorites rows={p.favorites} ticks={ticks} m={p.m} />
      </div>
      {p.hot}
      <Activity events={p.events} prev={prev} now={p.now} />
    </div>
  );
}
