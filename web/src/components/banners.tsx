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

/** Shown until a test on past prices beats just holding the coins (spec 7). */
export function NoEdgeBanner() {
  return (
    <Banner icon={<CircleAlert className="size-4" />} title="Not proven yet" tone="gold">
      In tests on past prices, following these calls made less money than just buying and holding the coins. Treat every
      call as practice, not advice.
    </Banner>
  );
}

export function CoolingDownBanner({ until }: { until: string }) {
  return (
    <Banner icon={<PauseCircle className="size-4" />} title="Taking a break">
      Several practice trades lost in a row, so Kairos won&apos;t open new ones until {dateTime(until)}. This protects
      against chasing losses.
    </Banner>
  );
}

export function LowLiquidityBanner() {
  return (
    <Banner icon={<Droplets className="size-4" />} title="Too small to judge">
      This coin is traded less than $50M a day. Small coins jump around unpredictably, so Kairos gives no call.
    </Banner>
  );
}
