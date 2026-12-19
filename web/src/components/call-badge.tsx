import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

import type { Call } from "@/lib/types";

const STYLE: Record<Call, string> = {
  PUMP: "bg-up/12 text-up ring-up/25",
  DUMP: "bg-down/12 text-down ring-down/25",
  SKIP: "bg-white/5 text-muted-foreground ring-white/10",
};

/** What each call means, in a few words. */
export const CALL_MEANING: Record<Call, string> = {
  PUMP: "Likely to go up",
  DUMP: "Likely to go down",
  SKIP: "Not sure, so wait",
};

export function CallBadge({ call, size = "md" }: { call: Call | null; size?: "sm" | "md" | "lg" }) {
  if (!call) return <span className="text-xs text-muted-foreground">No call yet</span>;
  const Icon = call === "PUMP" ? ArrowUpRight : call === "DUMP" ? ArrowDownRight : Minus;
  const sz =
    size === "lg" ? "px-3 py-1.5 text-base gap-1.5" : size === "sm" ? "px-1.5 py-0.5 text-[10px] gap-0.5" : "px-2 py-1 text-xs gap-1";
  return (
    <span
      title={CALL_MEANING[call]}
      className={`inline-flex items-center rounded-md font-semibold tracking-wide ring-1 ring-inset ${STYLE[call]} ${sz}`}
    >
      <Icon className={size === "lg" ? "size-4" : "size-3"} aria-hidden />
      {call}
    </span>
  );
}
