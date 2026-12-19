import { dateTime, timeAgo } from "@/lib/format";
import type { Run } from "@/lib/types";

const NAMES: Record<string, string> = { analyze: "Coins checked", paper: "Practice trades checked", retrain: "Kairos re-learned" };

/** "Last run" from the runs table. GitHub schedules can start late or be
 *  skipped, so this shows when the worker really ran (spec 12). */
export function LastRun({ runs, compact = false }: { runs: Record<string, Run>; compact?: boolean }) {
  const order = compact ? ["analyze"] : ["analyze", "paper", "retrain"];
  return (
    <ul className={compact ? "flex items-center" : "flex flex-col gap-1.5"}>
      {order.map((w) => {
        const r = runs[w];
        const color = !r ? "bg-muted-foreground" : r.status === "error" ? "bg-down" : r.status === "running" ? "bg-gold" : "bg-up";
        return (
          <li key={w} className="flex items-center gap-2 text-xs text-muted-foreground" title={r ? dateTime(r.started_at) : "Never"}>
            <span className={`size-1.5 rounded-full ${color}`} aria-hidden />
            <span>
              {compact ? "Updated" : NAMES[w]} {r ? timeAgo(r.finished_at ?? r.started_at) : "never"}
              {r?.status === "error" ? " (error)" : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
