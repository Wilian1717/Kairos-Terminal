import { Pause, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";

import { CallBadge } from "@/components/call-badge";
import { CoolingDownBanner, LowLiquidityBanner, NoEdgeBanner } from "@/components/banners";
import { CoinIcon } from "@/components/coin-icon";
import { FavoriteStar } from "@/components/favorite-star";
import { Hint } from "@/components/hint";
import { buttonVariants } from "@/components/ui/button";
import { coin, dateTime, money, pct, price, signedMoney, timeAgo } from "@/lib/format";
import { sellSplit } from "@/lib/trade-math";
import type { Currency, NewsItem, Report } from "@/lib/types";

function safeUrl(url: string | null): string | null {
  // Only plain web links: never javascript: or data: URLs from a feed
  return url && /^https?:\/\//i.test(url) ? url : null;
}

function Step({ n, className }: { n: string; className: string }) {
  return <span className={`num flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${className}`}>{n}</span>;
}

/** The answer in plain words, with the chances as a bar. */
function SimpleAnswer({ r, hours, currency, rate }: { r: Report; hours: number; currency: Currency; rate: number }) {
  const name = coin(r.symbol);
  if (r.low_liquidity) {
    return (
      <div className="rounded-xl bg-raised px-4 py-3 text-sm">
        <p className="font-medium">No call for small coins</p>
        <p className="text-muted-foreground">
          {name} trades less than $50M a day. Small coins jump around too easily for Kairos to judge, so it stays out.
        </p>
      </div>
    );
  }
  const look = {
    PUMP: {
      box: "border-up/30 bg-up/5",
      Icon: TrendingUp,
      color: "text-up",
      title: `Kairos thinks ${name} will likely go up`,
      todo: `Buy around ${price(r.entry, currency, rate)}, then sell a part at each target below. If the price falls to the stop loss, sell everything to keep the loss small.`,
    },
    DUMP: {
      box: "border-down/30 bg-down/5",
      Icon: TrendingDown,
      color: "text-down",
      title: `Kairos thinks ${name} may go down`,
      todo: `Don't buy ${name} now. If you already own some, be careful. This is only a warning: Kairos never bets on prices falling.`,
    },
    SKIP: {
      box: "border-border bg-raised/40",
      Icon: Pause,
      color: "text-muted-foreground",
      title: `Kairos isn't sure where ${name} goes next`,
      todo: "Wait. When it's unclear, not trading is a good choice. Kairos checks again in 4 hours.",
    },
  }[r.call];
  const up = r.p_up ?? null;
  const down = r.p_down ?? null;
  const flat = up != null && down != null ? Math.max(0, 1 - up - down) : null;
  return (
    <div className={`flex flex-col gap-3 rounded-xl border px-4 py-3.5 ${look.box}`}>
      <div className="flex items-start gap-3">
        <look.Icon className={`mt-0.5 size-5 shrink-0 ${look.color}`} aria-hidden />
        <div className="flex flex-col gap-1">
          <p className="font-medium">
            {look.title}
            <span className="font-normal text-muted-foreground"> in the next {hours} hours</span>
          </p>
          {r.call !== "SKIP" && r.confidence != null && (
            <p className="flex items-center text-sm text-muted-foreground">
              Confidence <span className={`num ml-1 font-medium ${look.color}`}>{pct(r.confidence, 0)}</span>
              <Hint term="confidence" />
            </p>
          )}
          <p className="text-sm">
            <span className="text-muted-foreground">What to do: </span>
            {look.todo}
          </p>
        </div>
      </div>
      {up != null && down != null && flat != null && (
        <div className="flex flex-col gap-1">
          <div className="flex h-2 overflow-hidden rounded-full bg-raised" aria-hidden>
            <span className="bg-up" style={{ width: `${up * 100}%` }} />
            <span className="bg-muted-foreground/40" style={{ width: `${flat * 100}%` }} />
            <span className="bg-down" style={{ width: `${down * 100}%` }} />
          </div>
          <p className="num flex items-center gap-3 text-xs">
            <span className="text-up">Up {pct(up, 0)}</span>
            <span className="text-muted-foreground">Little change {pct(flat, 0)}</span>
            <span className="text-down">Down {pct(down, 0)}</span>
            <Hint term="chance" />
          </p>
        </div>
      )}
    </div>
  );
}

function Sentiment({ value }: { value: number | null }) {
  if (value == null) return null;
  const color = value > 0.2 ? "bg-up" : value < -0.2 ? "bg-down" : "bg-muted-foreground";
  const word = value > 0.2 ? "Good news" : value < -0.2 ? "Bad news" : "Neutral news";
  return <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${color}`} title={word} aria-label={word} />;
}

export function ReportCard({
  report,
  news,
  currency,
  rate,
  balanceUsd,
  edgeProven,
  pausedUntil,
  starred = true,
}: {
  report: Report;
  news: NewsItem[];
  currency: Currency;
  rate: number;
  balanceUsd: number;
  edgeProven: boolean;
  pausedUntil: string | null;
  /** On your favorites (watchlist)? */
  starred?: boolean;
}) {
  const r = report;
  const pump = r.call === "PUMP";
  const entry = r.entry ?? 0;
  const fromEntry = (p: number) => {
    const v = (p / entry - 1) * 100;
    return `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
  };
  const hours = r.horizon_hours ?? 16;
  const split = sellSplit(r.tps.length);
  const sizeUsd = pump && r.size_pct != null ? r.size_pct * balanceUsd : null;
  const lossAtStop = pump && r.size_pct != null && r.stop_loss != null ? r.size_pct * (1 - r.stop_loss / entry) * balanceUsd : null;

  return (
    <div className="flex flex-col gap-4">
      {r.low_liquidity && <LowLiquidityBanner />}
      {pausedUntil && <CoolingDownBanner until={pausedUntil} />}
      {!edgeProven && !r.low_liquidity && <NoEdgeBanner />}

      <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-4 md:p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <CoinIcon symbol={r.symbol} size={36} />
            <div className="flex flex-col gap-0.5">
              <h2 className="flex items-center gap-1 text-lg font-medium">
                {coin(r.symbol)} <span className="text-muted-foreground">/ USDT</span>
                <FavoriteStar symbol={r.symbol} starred={starred} size="sm" />
              </h2>
              <p className="text-xs text-muted-foreground" title={dateTime(r.created_at)}>
                checked {timeAgo(r.created_at)} · looks {hours} hours ahead
                {!r.scheduled && " · you asked for this one"}
              </p>
            </div>
          </div>
          <CallBadge call={r.call} size="lg" />
        </header>

        {/* The simple answer: what Kairos thinks and what a beginner should do */}
        <SimpleAnswer r={r} hours={hours} currency={currency} rate={rate} />

        {pump && r.stop_loss != null && (
          <div className="flex flex-col gap-3">
            <h3 className="flex items-center text-xs text-muted-foreground">
              The plan, step by step <Hint term="target" />
            </h3>
            <ol className="flex flex-col gap-2 text-sm">
              <li className="flex items-center gap-3">
                <Step n="1" className="bg-entry/15 text-entry" />
                <span className="flex-1">
                  Buy at <span className="num font-medium">{price(entry, currency, rate)}</span>
                  {sizeUsd != null && (
                    <span className="text-muted-foreground">
                      {" "}
                      with <span className="num">{money(sizeUsd, currency, rate)}</span>
                    </span>
                  )}
                </span>
              </li>
              {r.tps.map((tp, i) => (
                <li key={tp.n} className="flex items-center gap-3">
                  <Step n={String(i + 2)} className="bg-up/15 text-up" />
                  <span className="flex flex-1 flex-col">
                    <span>
                      If it reaches <span className="num font-medium text-up">{price(tp.price, currency, rate)}</span>{" "}
                      <span className="num text-xs text-muted-foreground">({fromEntry(tp.price)})</span>, sell {pct(split[i], 0)}
                      {sizeUsd != null && (
                        <span className="num text-up"> ≈ {signedMoney(sizeUsd * split[i] * (tp.price / entry - 1), currency, rate)}</span>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Target {tp.n}
                      {tp.hit_rate != null ? ` · reached ${pct(tp.hit_rate, 0)} of the time in tests` : ""}
                      {i === 0 ? " · then the stop loss moves up to the buy price" : ""}
                    </span>
                  </span>
                </li>
              ))}
              <li className="flex items-center gap-3">
                <Step n="!" className="bg-down/15 text-down" />
                <span className="flex flex-1 flex-col">
                  <span>
                    If it falls to <span className="num font-medium text-down">{price(r.stop_loss, currency, rate)}</span>{" "}
                    <span className="num text-xs text-muted-foreground">({fromEntry(r.stop_loss)})</span>, sell everything left
                    {lossAtStop != null && <span className="num text-down"> ≈ {signedMoney(-lossAtStop, currency, rate)}</span>}
                  </span>
                  <span className="flex items-center text-xs text-muted-foreground">
                    Stop loss: it keeps a loss small <Hint term="stopLoss" />
                  </span>
                </span>
              </li>
            </ol>
            {sizeUsd != null && (
              <p className="flex items-center text-xs text-muted-foreground">
                Money amounts use {pct(r.size_pct, 0)} of Kairos&apos;s practice money, before fees. <Hint term="moneyIn" />
              </p>
            )}
          </div>
        )}

        {!r.low_liquidity && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={`/practice/new?s=${r.symbol}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Trade it myself
            </Link>
            <span className="text-xs text-muted-foreground">
              {pump ? "Practice this plan with pretend money, or change it." : "Practice your own idea with pretend money."}
            </span>
          </div>
        )}

        {/* The words, written by the AI from the numbers above */}
        {r.ai_ok ? (
          <div className="flex flex-col gap-4 text-sm leading-relaxed">
            {r.chart_explanation && (
              <div className="flex flex-col gap-1">
                <h3 className="text-xs text-muted-foreground">What the chart says</h3>
                <p>{r.chart_explanation}</p>
              </div>
            )}
            {r.news_summary && (
              <div className="flex flex-col gap-1">
                <h3 className="text-xs text-muted-foreground">What the news says</h3>
                <p>{r.news_summary}</p>
              </div>
            )}
            {!!r.risk_notes?.length && (
              <div className="flex flex-col gap-1">
                <h3 className="text-xs text-muted-foreground">Things to watch out for</h3>
                <ul className="list-disc space-y-1 pl-4 marker:text-muted-foreground">
                  {r.risk_notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            The written explanation is missing this time. The numbers above come from code and are still correct.
          </p>
        )}

        {news.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="flex items-center gap-3 text-xs text-muted-foreground">
              Latest news
              <span className="flex items-center gap-1">
                <i className="size-1.5 rounded-full bg-up" /> good
              </span>
              <span className="flex items-center gap-1">
                <i className="size-1.5 rounded-full bg-down" /> bad
              </span>
            </h3>
            <ul className="flex flex-col gap-2.5">
              {news.map((n) => {
                const url = safeUrl(n.url);
                return (
                  <li key={n.id} className="flex gap-2.5 text-sm">
                    <Sentiment value={n.sentiment} />
                    <div className="flex min-w-0 flex-col">
                      {url ? (
                        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-gold">
                          {n.title}
                        </a>
                      ) : (
                        <span>{n.title}</span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {n.source ?? "News"} · {timeAgo(n.published_at)}
                        {(n.importance ?? 0) >= 4 && <span className="text-gold"> · big news</span>}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {r.model_version && <p className="text-[11px] text-muted-foreground">Kairos version {r.model_version}</p>}
      </section>
    </div>
  );
}
