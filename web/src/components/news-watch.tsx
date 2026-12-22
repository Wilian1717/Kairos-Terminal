import { Newspaper } from "lucide-react";

import { Panel } from "@/components/panel";
import { safeUrl } from "@/components/simple-answer";
import { coin, dateTime } from "@/lib/format";
import type { WatchedNews } from "@/lib/types";

const LEVEL: Record<"bad" | "big" | "good", { label: string; tone: string }> = {
  bad: { label: "Bad news", tone: "bg-down/12 text-down" },
  big: { label: "Big news", tone: "bg-gold/12 text-gold" },
  good: { label: "Good news", tone: "bg-up/12 text-up" },
};

/** On an open trade's page: what the hourly news watch found since the buy. */
export function NewsWatchPanel({ symbol, items, mine }: { symbol: string; items: WatchedNews[]; mine: boolean }) {
  const name = coin(symbol);
  const big = items.filter((n) => n.level);
  return (
    <Panel
      title={
        <span className="inline-flex items-center gap-2">
          <Newspaper className="size-4" aria-hidden /> News watch
        </span>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">
          While this trade is open, Kairos reads new headlines about {name} every hour and lists the big ones here. It only
          warns{mine ? ": it never sells for you" : ""}.
        </p>
        {big.length ? (
          <ul className="flex flex-col gap-2.5">
            {big.map((n) => {
              const url = safeUrl(n.url);
              const lv = LEVEL[n.level ?? "big"];
              return (
                <li key={n.id} className="flex flex-col gap-1 rounded-lg bg-raised px-3 py-2.5">
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className={`rounded px-1.5 py-px font-medium ${lv.tone}`}>{lv.label}</span>
                    {n.source?.replace(/^google\//, "")} · {dateTime(n.published_at)}
                  </span>
                  {url ? (
                    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-gold">
                      {n.title}
                    </a>
                  ) : (
                    <span>{n.title}</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-lg bg-raised px-3 py-2.5">
            {items.length
              ? `${items.length} new ${items.length === 1 ? "headline" : "headlines"} about ${name} since the buy, none big enough to worry about.`
              : `No new headlines about ${name} since the buy yet.`}
          </p>
        )}
      </div>
    </Panel>
  );
}
