import { Hint } from "@/components/hint";
import { Tile } from "@/components/panel";
import { coin, money, pct, signedMoney, signedPct } from "@/lib/format";
import { hoursText, type Totals } from "@/lib/trade-stats";
import type { Currency } from "@/lib/types";

export const MIN_TRADES = 30; // spec 10: no conclusions before 30 finished trades

/** "Too early to judge" until 30 finished trades. */
export function TooEarly({ finished, who }: { finished: number; who: string }) {
  if (finished >= MIN_TRADES) return null;
  return (
    <div className="mb-4 flex flex-col gap-2 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3">
      <span className="font-medium">Too early to judge</span>
      <span className="text-sm text-muted-foreground">
        {finished} of {MIN_TRADES} finished trades. With fewer than {MIN_TRADES}, good or bad results could just be luck, so
        treat {who} numbers as a first look.
      </span>
      <div className="h-1 overflow-hidden rounded-full bg-raised">
        <div className="h-full bg-gold" style={{ width: `${Math.min(100, (finished / MIN_TRADES) * 100)}%` }} />
      </div>
    </div>
  );
}

/** The main numbers of a practice account, in money and plain words. */
export function StatTiles({ t, startUsd, currency, rate }: { t: Totals; startUsd: number; currency: Currency; rate: number }) {
  const ret = startUsd ? t.profit / startUsd : 0;
  const tone = (x: number) => (x > 0 ? "up" : x < 0 ? "down" : undefined);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile
        label="Money now"
        value={money(t.valueNow, currency, rate)}
        sub={`started with ${money(startUsd, currency, rate)}`}
      />
      <Tile
        label="Total profit or loss"
        value={signedMoney(t.profit, currency, rate)}
        tone={tone(t.profit)}
        sub={`${signedPct(ret)} · after fees`}
      />
      <Tile
        label="Won / lost"
        value={
          <span>
            <span className="text-up">{t.won}</span> <span className="text-muted-foreground">/</span>{" "}
            <span className="text-down">{t.lost}</span>
          </span>
        }
        sub={t.finished ? `${pct(t.winRate, 0)} of trades made money · ${t.open} open` : `${t.open} open`}
      />
      <Tile
        label={
          <span className="inline-flex items-center">
            Average win / loss <Hint term="avgResult" />
          </span>
        }
        value={
          <span className="text-xl">
            <span className="text-up">{t.avgWin != null ? signedMoney(t.avgWin, currency, rate) : "n/a"}</span>
            <span className="text-muted-foreground"> / </span>
            <span className="text-down">{t.avgLoss != null ? signedMoney(t.avgLoss, currency, rate) : "n/a"}</span>
          </span>
        }
        sub="per finished trade"
      />
      <Tile
        label="Best trade"
        value={t.best ? signedMoney(t.best.profit, currency, rate) : "n/a"}
        tone={t.best ? tone(t.best.profit) : undefined}
        sub={t.best ? coin(t.best.trade.symbol) : "no finished trades yet"}
      />
      <Tile
        label="Worst trade"
        value={t.worst ? signedMoney(t.worst.profit, currency, rate) : "n/a"}
        tone={t.worst ? tone(t.worst.profit) : undefined}
        sub={t.worst ? coin(t.worst.trade.symbol) : "needs 2 finished trades"}
      />
      <Tile label="Average time held" value={hoursText(t.avgHoldHours)} sub="from buy to last sell" />
      <Tile label="Finished trades" value={t.finished} sub={`${MIN_TRADES} needed before judging`} />
    </div>
  );
}
