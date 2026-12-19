"use client";

import dynamic from "next/dynamic";

import type { EquityPoint } from "./equity-chart";

const EquityChart = dynamic(() => import("./equity-chart"), {
  ssr: false,
  loading: () => <div className="h-[260px] w-full animate-pulse rounded-lg bg-raised" />,
});

export default function EquityLoader(props: { points: EquityPoint[]; compare?: EquityPoint[] }) {
  return <EquityChart {...props} />;
}
