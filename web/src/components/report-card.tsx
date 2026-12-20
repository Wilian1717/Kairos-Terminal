import Link from "next/link";

import { CallBadge } from "@/components/call-badge";
import { CoolingDownBanner, LowLiquidityBanner, NoEdgeBanner } from "@/components/banners";
import { CoinIcon } from "@/components/coin-icon";
import { FavoriteStar } from "@/components/favorite-star";
import { Hint } from "@/components/hint";
import { NewsList, ReportWords } from "@/components/report-words";
import { SimpleAnswer } from "@/components/simple-answer";
import { buttonVariants } from "@/components/ui/button";
import { coin, dateTime, money, pct, price, signedMoney, timeAgo } from "@/lib/format";
import { sellSplit } from "@/lib/trade-math";
import type { Currency, NewsItem, Report } from "@/lib/types";

function Step({ n, className }: { n: string; className: string }) {
  return <span className={`num flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${className}`}>{n}</span>;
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
        <ReportWords r={r} />
        <NewsList news={news} />

        {r.model_version && <p className="text-[11px] text-muted-foreground">Kairos version {r.model_version}</p>}
      </section>
    </div>
  );
}
