import { CircleAlert, Droplets, PauseCircle } from "lucide-react";
import type { ReactNode } from "react";

import { dateTime } from "@/lib/format";

function Banner({ icon, title, children, tone = "muted" }: { icon: ReactNode; title: string; children: ReactNode; tone?: "muted" | "gold" }) {
  return (
    <div
      className={`flex gap-3 rounded-xl border px-4 py-3 text-sm ${
        tone === "gold" ? "border-gold/30 bg-gold/5" : "border-border bg-raised"
      }`}
    >
      <span className={`mt-0.5 shrink-0 ${tone === "gold" ? "text-gold" : "text-muted-foreground"}`}>{icon}</span>
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground">{children}</span>
      </div>
    </div>
  );
}

/** "No proven edge yet": shown until a backtest beats buy and hold after fees (spec 7). */
export function NoEdgeBanner() {
  return (
    <Banner icon={<CircleAlert className="size-4" />} title="No proven edge yet" tone="gold">
      The backtest has not shown that these calls beat buy and hold after fees. Treat every call as practice.
    </Banner>
  );
}

export function CoolingDownBanner({ until }: { until: string }) {
  return (
    <Banner icon={<PauseCircle className="size-4" />} title="Cooling down">
      Too many losses in a row, so new paper trades are paused until {dateTime(until)}.
    </Banner>
  );
}

export function LowLiquidityBanner() {
  return (
    <Banner icon={<Droplets className="size-4" />} title="Low liquidity: no signal">
      This coin trades less than $50M a day, so Kairos gives no call for it.
    </Banner>
  );
}
