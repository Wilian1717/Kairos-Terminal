import { safeUrl } from "@/components/simple-answer";
import { timeAgo } from "@/lib/format";
import type { NewsItem, Report } from "@/lib/types";

// The written part of a check: what the AI said about the chart, the news and
// the risks, and the headlines it read. Used on coin reports and the Trade page.

function Sentiment({ value }: { value: number | null }) {
  if (value == null) return null;
  const color = value > 0.2 ? "bg-up" : value < -0.2 ? "bg-down" : "bg-muted-foreground";
  const word = value > 0.2 ? "Good news" : value < -0.2 ? "Bad news" : "Neutral news";
  return <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${color}`} title={word} aria-label={word} />;
}

/** The words, written by the AI from the numbers. */
export function ReportWords({ r }: { r: Report }) {
  if (!r.ai_ok) {
    return (
      <p className="text-sm text-muted-foreground">
        The written explanation is missing this time. The numbers come from code and are still correct.
      </p>
    );
  }
  return (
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
  );
}

/** The headlines Kairos read, with a dot for good or bad news. */
export function NewsList({ news }: { news: NewsItem[] }) {
  if (!news.length) return null;
  return (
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
  );
}
