import { Flame } from "lucide-react";
import Link from "next/link";

import { CALL_MEANING, CallBadge } from "@/components/call-badge";
import { CoinIcon } from "@/components/coin-icon";
import { FavoriteStar } from "@/components/favorite-star";
import { Hint } from "@/components/hint";
import { Panel } from "@/components/panel";
import { safeUrl } from "@/components/simple-answer";
import { buttonVariants } from "@/components/ui/button";
import { coin, pct, price, signedPct, timeAgo } from "@/lib/format";
import type { Currency, HotCoin, HotList, HotPick } from "@/lib/types";

type Money = { currency: Currency; rate: number };

function HotCard({ c, starred, m, now }: { c: HotCoin; starred: boolean; m: Money; now: number }) {
  const ch = c.change_24h;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/coin/${c.symbol}`} className="flex items-center gap-2.5 hover:text-gold">
          <CoinIcon symbol={c.symbol} size={32} />
          <span className="flex flex-col">
            <span className="font-medium">{coin(c.symbol)}</span>
            <span className="num text-xs text-muted-foreground">{price(c.price, m.currency, m.rate)}</span>
          </span>
        </Link>
        <span className="flex items-center gap-1">
          {ch != null && (
            <span className={`num text-sm ${ch >= 0 ? "text-up" : "text-down"}`}>
              {signedPct(ch, 1)} <span className="text-[11px] text-muted-foreground">in 24 h</span>
            </span>
          )}
          <FavoriteStar symbol={c.symbol} starred={starred} size="sm" />
        </span>
      </div>

      <p className="num text-xs text-muted-foreground">
        Traded {c.volume_ratio.toFixed(1)}× more than on a usual day · in {c.news_count} news stories today
      </p>
      {c.why && (
        <p className="text-sm">
          <span className="text-xs text-muted-foreground">Why it&apos;s hot (AI): </span>
          {c.why}
        </p>
      )}
      <ul className="flex flex-col gap-1.5">
        {c.headlines.map((h, i) => {
          const url = safeUrl(h.url);
          return (
            <li key={i} className="text-xs leading-relaxed">
              {url ? (
                <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-gold">
                  {h.title}
                </a>
              ) : (
                h.title
              )}
              <span className="text-muted-foreground">
                {" "}
                · {h.source ?? "News"} · {timeAgo(h.published_at, now)}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-1 rounded-lg bg-raised px-3 py-2 text-xs">
        {c.kairos ? (
          <>
            <span className="flex flex-wrap items-center gap-1.5">
              From the chart alone, Kairos says <CallBadge call={c.kairos.call} size="sm" />
              <span className="text-muted-foreground">{CALL_MEANING[c.kairos.call]}</span>
            </span>
            <span className="text-muted-foreground">
              The news is not part of this answer.
              {!c.kairos.trained_on && " Kairos learned from other coins, so this is less tested."}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">No chart answer from Kairos for this coin (too little price history).</span>
        )}
      </div>

      <Link href={`/practice/new?s=${c.symbol}`} className={`${buttonVariants({ variant: "outline", size: "sm" })} self-start`}>
        Full check and trade it myself
      </Link>
    </div>
  );
}

/** Did hot coins keep going? Each coin's price 24 hours after it joined the list. */
function Scoreboard({ picks }: { picks: HotPick[] }) {
  if (!picks.length) return null;
  const scored = picks.filter((p) => p.change_after != null);
  const n = scored.length;
  const up = scored.filter((p) => (p.change_after as number) > 0).length;
  const avg = n ? scored.reduce((sum, p) => sum + (p.change_after as number), 0) / n : null;
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3 text-sm">
      <h3 className="text-xs text-muted-foreground">Did hot coins keep going up? Their price 24 hours after joining the list</h3>
      {n ? (
        <p>
          <span className="num">{up}</span> of <span className="num">{n}</span> were higher ({pct(up / n, 0)}), with an average change
          of <span className={`num ${(avg ?? 0) >= 0 ? "text-up" : "text-down"}`}>{signedPct(avg, 1)}</span>.
        </p>
      ) : (
        <p className="text-muted-foreground">
          {picks.length} coin{picks.length > 1 ? "s" : ""} listed so far. The first result shows up 24 hours after a coin joins.
        </p>
      )}
      {n < 30 && <p className="text-xs text-muted-foreground">Too early to say: wait for 30 or more results before trusting this.</p>}
    </div>
  );
}

/** Coins in the news today that are also traded much more than usual. Updated every hour. */
export function HotCoins({ list, picks, watchlist, m, now }: { list: HotList | null; picks: HotPick[]; watchlist: string[]; m: Money; now: number }) {
  return (
    <Panel
      title={
        <span className="inline-flex items-center gap-1.5">
          <Flame className="size-4 text-gold" aria-hidden /> Hot right now <Hint term="hotCoins" />
        </span>
      }
      action={list && <span className="text-xs text-muted-foreground">updated {timeAgo(list.created_at, now)}</span>}
    >
      <div className="flex flex-col gap-4">
        {!list ? (
          <p className="text-sm text-muted-foreground">The first hot list shows up after the next hourly check.</p>
        ) : list.coins.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {list.coins.map((c) => (
              <HotCard key={c.symbol} c={c} starred={watchlist.includes(c.symbol)} m={m} now={now} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No coin is hot right now. Kairos looked at {list.scanned} big coins (traded at least $50M a day) and {list.headlines} news
            stories from the last day. A coin is hot when it is in several stories and traded much more than usual. Quiet days are
            normal.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Hot means people are paying attention, not that the price will go up. Prices often jump on news and then fall back.
        </p>
        <Scoreboard picks={picks} />
      </div>
    </Panel>
  );
}
