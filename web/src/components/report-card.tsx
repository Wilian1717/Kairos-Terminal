import Link from "next/link";

import { CALL_MEANING, CallBadge } from "@/components/call-badge";
import { CoolingDownBanner, LowLiquidityBanner, NoEdgeBanner } from "@/components/banners";
import { Hint } from "@/components/hint";
import { buttonVariants } from "@/components/ui/button";
import { coin, dateTime, money, pct, price, timeAgo } from "@/lib/format";
import type { Currency, NewsItem, Report } from "@/lib/types";

function safeUrl(url: string | null): string | null {
  // Only plain web links: never javascript: or data: URLs from a feed
  return url && /^https?:\/\//i.test(url) ? url : null;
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
}: {
  report: Report;
  news: NewsItem[];
  currency: Currency;
  rate: number;
  balanceUsd: number;
  edgeProven: boolean;
  pausedUntil: string | null;
}) {
  const r = report;
  const pump = r.call === "PUMP";
  const entry = r.entry ?? 0;
  const fromEntry = (p: number) => {
    const v = (p / entry - 1) * 100;
    return `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
  };
  const sizeUsd = pump && r.size_pct != null ? r.size_pct * balanceUsd : null;
  const lossAtStop = pump && r.size_pct != null && r.stop_loss != null ? r.size_pct * (1 - r.stop_loss / entry) * balanceUsd : null;

  return (
    <div className="flex flex-col gap-4">
      {r.low_liquidity && <LowLiquidityBanner />}
      {pausedUntil && <CoolingDownBanner until={pausedUntil} />}
      {!edgeProven && !r.low_liquidity && <NoEdgeBanner />}

      <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-4 md:p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-medium">
              {coin(r.symbol)} <span className="text-muted-foreground">/ USDT</span>
            </h2>
            <p className="text-xs text-muted-foreground" title={dateTime(r.created_at)}>
              {timeAgo(r.created_at)} · looks {r.horizon_hours ?? 16} hours ahead
              {!r.scheduled && " · you asked for this one"}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <CallBadge call={r.call} size="lg" />
            <span className="flex items-center text-xs text-muted-foreground">
              {r.low_liquidity ? "No call" : CALL_MEANING[r.call]}
              <Hint term={r.call === "PUMP" ? "pump" : r.call === "DUMP" ? "dump" : "skip"} />
            </span>
          </div>
        </header>

        {/* The numbers, all computed by code */}
        <div className="flex items-end justify-between gap-4">
          {r.call !== "SKIP" && r.confidence != null ? (
            <div className="flex flex-col">
              <span className="num text-4xl font-medium">{pct(r.confidence, 0)}</span>
              <span className="flex items-center text-xs text-muted-foreground">
                confidence <Hint term="confidence" />
              </span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {r.low_liquidity
                ? "Kairos gives no call for small coins."
                : "Kairos isn't sure which way the price will go, so the best move is to wait."}
            </p>
          )}
          {r.p_up != null && r.p_down != null && (
            <div className="num flex shrink-0 flex-col items-end text-xs text-muted-foreground">
              <span>
                Chance up <span className="text-up">{pct(r.p_up, 0)}</span>
              </span>
              <span className="flex items-center">
                Chance down <span className="ml-1 text-down">{pct(r.p_down, 0)}</span>
                <Hint term="chance" />
              </span>
            </div>
          )}
        </div>

        {pump && r.stop_loss != null && (
          <div className="flex flex-col gap-3">
            <h3 className="text-xs text-muted-foreground">The plan</h3>
            <table className="num w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">Step</th>
                  <th className="pb-2 text-right font-normal">Price</th>
                  <th className="pb-2 text-right font-normal">Change</th>
                  <th className="pb-2 text-right font-normal">
                    <span className="inline-flex items-center">
                      Reached before <Hint term="reached" />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-1.5">
                <tr className="border-t border-border">
                  <td className="font-sans text-entry">
                    Buy at <Hint term="buyAt" />
                  </td>
                  <td className="text-right">{price(entry, currency, rate)}</td>
                  <td />
                  <td />
                </tr>
                <tr className="border-t border-border">
                  <td className="font-sans text-down">
                    Stop loss <Hint term="stopLoss" />
                  </td>
                  <td className="text-right">{price(r.stop_loss, currency, rate)}</td>
                  <td className="text-right text-down">{fromEntry(r.stop_loss)}</td>
                  <td />
                </tr>
                {r.tps.map((tp) => (
                  <tr key={tp.n} className="border-t border-border">
                    <td className="font-sans text-up">
                      Target {tp.n}
                      {tp.n === 1 && <Hint term="target" />}
                    </td>
                    <td className="text-right">{price(tp.price, currency, rate)}</td>
                    <td className="text-right text-up">{fromEntry(tp.price)}</td>
                    <td className="text-right">{tp.hit_rate != null ? pct(tp.hit_rate, 0) : "n/a"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sizeUsd != null && (
              <p className="rounded-lg bg-raised px-3 py-2.5 text-sm">
                <span className="inline-flex items-center text-xs text-muted-foreground">
                  Money to put in <Hint term="moneyIn" />
                </span>
                <br />
                Use <span className="num font-medium">{money(sizeUsd, currency, rate)}</span>{" "}
                <span className="text-muted-foreground">({pct(r.size_pct, 0)} of your practice money).</span>{" "}
                {lossAtStop != null && (
                  <span className="text-muted-foreground">
                    If the price falls to the stop loss, you lose about <span className="num">{money(lossAtStop, currency, rate)}</span>,
                    plus fees.
                  </span>
                )}
              </p>
            )}
            {r.tps.some((t) => t.hit_rate == null) && (
              <p className="text-xs text-muted-foreground">n/a: too few past tests at this confidence to say.</p>
            )}
          </div>
        )}

        {r.call === "DUMP" && (
          <p className="rounded-lg bg-raised px-3 py-2.5 text-sm text-muted-foreground">
            Warning only: the price may fall. Kairos never bets on prices falling. It&apos;s a hint to wait before buying, or to
            be careful with coins you already own.
          </p>
        )}

        {!r.low_liquidity && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link href={`/paper/new?s=${r.symbol}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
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
