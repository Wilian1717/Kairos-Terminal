import { OctagonAlert, Pause, TrendingDown, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";

import { Hint } from "@/components/hint";
import { coin, pct, price, timeAgo } from "@/lib/format";
import type { Currency, NewsBrake, Report } from "@/lib/types";

export function safeUrl(url: string | null | undefined): string | null {
  // Only plain web links: never javascript: or data: URLs from a feed
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/** Why Kairos waits although its numbers said PUMP: the headline that pulled the news brake. */
export function NewsBrakeNote({ brake }: { brake: NewsBrake }) {
  const url = safeUrl(brake.url);
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-down/30 bg-down/5 px-3 py-2.5 text-sm">
      <p className="flex items-center font-medium">
        News brake <Hint term="newsBrake" />
      </p>
      <p className="text-muted-foreground">
        The chart said PUMP
        {brake.was?.confidence != null && <> ({pct(brake.was.confidence, 0)} confidence)</>}, but big bad news came out in the last
        day, so Kairos waits instead:
      </p>
      <p>
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-gold">
            {brake.title}
          </a>
        ) : (
          brake.title
        )}
        <span className="text-xs text-muted-foreground">
          {" "}
          · {brake.source ?? "News"} · {timeAgo(brake.published_at)}
        </span>
      </p>
    </div>
  );
}

/** The answer in plain words, with the chances as a bar.
 *  `todo` replaces the "What to do" line, for example when the coin is already bought. */
export function SimpleAnswer({
  r,
  hours,
  currency,
  rate,
  todo,
}: {
  r: Report;
  hours: number;
  currency: Currency;
  rate: number;
  todo?: { label: string; text: ReactNode };
}) {
  const name = coin(r.symbol);
  if (r.low_liquidity) {
    return (
      <div className="rounded-xl bg-raised px-4 py-3 text-sm">
        <p className="font-medium">No call for small coins</p>
        <p className="text-muted-foreground">
          {name} trades less than $50M a day. Small coins jump around too easily for Kairos to judge, so it stays out.
        </p>
        {todo && (
          <p className="mt-2">
            <span className="text-muted-foreground">{todo.label} </span>
            {todo.text}
          </p>
        )}
      </div>
    );
  }
  const braked = r.call === "SKIP" && !!r.news_brake;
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
    SKIP: braked
      ? {
          box: "border-down/30 bg-raised/40",
          Icon: OctagonAlert,
          color: "text-down",
          title: `Kairos is waiting because of bad news about ${name}`,
          todo: "Wait. Big bad news can push the price down fast, even when the chart looks good. Kairos checks again in 4 hours.",
        }
      : {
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
            {!braked && <span className="font-normal text-muted-foreground"> in the next {hours} hours</span>}
          </p>
          {r.call !== "SKIP" && r.confidence != null && (
            <p className="flex items-center text-sm text-muted-foreground">
              Confidence <span className={`num ml-1 font-medium ${look.color}`}>{pct(r.confidence, 0)}</span>
              <Hint term="confidence" />
            </p>
          )}
          <p className="text-sm">
            <span className="text-muted-foreground">{todo?.label ?? "What to do:"} </span>
            {todo?.text ?? look.todo}
          </p>
        </div>
      </div>
      {r.news_brake && <NewsBrakeNote brake={r.news_brake} />}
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
