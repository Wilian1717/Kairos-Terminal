import Link from "next/link";

import { CallBadge } from "@/components/call-badge";
import { FavoriteStar } from "@/components/favorite-star";
import { Hint } from "@/components/hint";
import { Panel } from "@/components/panel";
import { NewsList, ReportWords } from "@/components/report-words";
import { LEARNED_FROM, type CheckState } from "@/lib/checks";
import { clock, coin, dateTime, price, timeAgo } from "@/lib/format";
import type { Currency, NewsItem, Report } from "@/lib/types";

// Kairos's newest check on one coin, shown next to your trading: on the Trade it
// myself page and on each open trade's page. The "Analyze now" button and the
// automatic check live in CheckStatus (it runs in the browser).

type Money = { currency: Currency; rate: number };

/** "Kairos's check on X": when it was made, at what price, and when the next one runs. */
export function KairosCheckHeader({
  symbol,
  rep,
  starred,
  check,
  m,
  renderedAt,
}: {
  symbol: string;
  rep: Report | null;
  starred: boolean;
  check: CheckState;
  m: Money;
  renderedAt: number;
}) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="flex items-center gap-1 text-sm font-medium">
          Kairos&apos;s check on {coin(symbol)}
          <FavoriteStar symbol={symbol} starred={starred} size="sm" />
        </h2>
        <p className="text-xs text-muted-foreground" title={rep ? dateTime(rep.created_at) : undefined}>
          {rep ? (
            <>
              Checked {timeAgo(rep.created_at, renderedAt)} ({dateTime(rep.created_at)}), when the price was{" "}
              <span className="num">{price(rep.plan?.entry ?? rep.entry, m.currency, m.rate)}</span>
              {!rep.scheduled && " · you asked for this one"}
            </>
          ) : (
            "Not checked yet."
          )}
        </p>
        <p className="flex items-center text-xs text-muted-foreground">
          {check.nextCheck != null ? (
            <>Next regular check about {clock(check.nextCheck)}.</>
          ) : (
            <>Not a favorite, so it is only checked when you open it here or press Analyze now. Star it for a check every 4 hours.</>
          )}
          <Hint term="nextCheck" />
        </p>
      </div>
      {rep && <CallBadge call={rep.call} size="lg" />}
    </header>
  );
}

/** Small print under the answer: coins Kairos didn't learn from, and that it isn't proven yet. */
export function KairosNotes({ symbol, proven }: { symbol: string; proven: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
      {!LEARNED_FROM.includes(symbol) && (
        <p>Kairos learned from BTC, ETH, SOL, BNB and XRP. On other coins its calls are less tested.</p>
      )}
      {!proven && (
        <p className="flex items-center">
          Not proven yet: in tests, following Kairos&apos;s calls made less than just holding the coins. Treat it as practice.
          <Hint term="notProven" />
        </p>
      )}
    </div>
  );
}

/** The written reasons and the headlines behind the check. */
export function KairosWhy({ symbol, rep, news }: { symbol: string; rep: Report | null; news: NewsItem[] }) {
  return (
    <Panel title="Why Kairos thinks so">
      {rep ? (
        <div className="flex flex-col gap-5">
          <ReportWords r={rep} />
          <NewsList news={news} />
          <Link href={`/coin/${symbol}`} className="self-start text-xs text-gold hover:underline">
            Past calls on {coin(symbol)}
          </Link>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Shows up after Kairos&apos;s first check of {coin(symbol)}.</p>
      )}
    </Panel>
  );
}
