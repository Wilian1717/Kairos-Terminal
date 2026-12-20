"use client";

import dynamic from "next/dynamic";

import LivePrice from "./live-price";
import type { PriceChartProps } from "./price-chart";

// The chart library only works in the browser and is fairly big, so it loads
// after the page shell (spec 13.7). A skeleton holds its place meanwhile.
const PriceChart = dynamic(() => import("./price-chart"), {
  ssr: false,
  loading: () => (
    <div className="flex flex-col gap-2">
      <div className="h-6 w-40 animate-pulse rounded-md bg-raised" />
      <div className="h-[340px] w-full animate-pulse rounded-lg bg-raised md:h-[460px]" />
    </div>
  ),
});

export default function ChartLoader(props: PriceChartProps) {
  // Live charts get the big price on top; a finished trade's chart shows the past only
  const live = props.live !== false && !props.endTime;
  return (
    <div className="flex flex-col gap-4">
      {live && <LivePrice symbol={props.symbol} currency={props.currency} rate={props.rate} />}
      <PriceChart {...props} />
    </div>
  );
}
