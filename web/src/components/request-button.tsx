"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { getBrowserClient } from "@/lib/supabase/browser";

export type RequestStatus = "idle" | "sending" | "queued" | "running" | "done" | "error";

const LABEL: Record<RequestStatus, string> = {
  idle: "",
  sending: "Sending",
  queued: "Queued",
  running: "Running",
  done: "Done",
  error: "Failed",
};

/** Ask the worker for an analysis or a backtest (spec 13.4). The API route starts
 *  a GitHub workflow; this hook then follows the request row through Realtime. */
export function useWorkerRequest(kind: "analyze" | "backtest") {
  const router = useRouter();
  const [status, setStatus] = useState<RequestStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);

  useEffect(() => {
    if (!requestId) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    const apply = (row: { status: RequestStatus; error: string | null }) => {
      if (cancelled) return;
      setStatus(row.status);
      if (row.status === "done") {
        setMessage(kind === "backtest" ? "Test finished. The results are below." : null);
        setRequestId(null); // stop listening
        router.refresh();
      }
      if (row.status === "error") {
        setMessage(row.error ?? "Something went wrong");
        setRequestId(null);
      }
    };
    getBrowserClient().then((supabase) => {
      if (cancelled) return;
      const channel = supabase
        .channel(`request-${requestId}`)
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "analysis_requests", filter: `id=eq.${requestId}` },
          (payload) => apply(payload.new as { status: RequestStatus; error: string | null }),
        )
        .subscribe(async (state) => {
          if (state !== "SUBSCRIBED") return;
          // In case the worker changed the row before we started listening
          const { data } = await supabase.from("analysis_requests").select("status, error").eq("id", requestId).single();
          if (data && data.status !== "queued") apply(data as { status: RequestStatus; error: string | null });
        });
      cleanup = () => void supabase.removeChannel(channel);
    });
    // A GitHub run can be dropped or stuck: stop waiting after a while.
    // This timer only lives while the request is still open.
    const giveUp = setTimeout(
      () => {
        setStatus("error");
        setMessage("No answer from the worker. Check the GitHub Actions page.");
        setRequestId(null);
      },
      (kind === "backtest" ? 60 : 15) * 60 * 1000,
    );
    return () => {
      cancelled = true;
      clearTimeout(giveUp);
      cleanup?.();
    };
  }, [requestId, router, kind]);

  const start = useCallback(
    async (body: Record<string, unknown> = {}) => {
      setStatus("sending");
      setMessage(null);
      try {
        const res = await fetch(`/api/${kind}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
        if (data.fresh) {
          // Already up to date (an automatic check): just show the newest data
          setStatus("done");
          router.refresh();
          return;
        }
        setRequestId(data.id);
        setStatus("queued");
      } catch (e) {
        setStatus("error");
        setMessage(e instanceof Error ? e.message : "Something went wrong");
      }
    },
    [kind, router],
  );

  const busy = status === "sending" || status === "queued" || status === "running";
  return { status, message, busy, start };
}

/** Analyze / Backtest button. */
export default function RequestButton({
  kind,
  symbol,
  label,
  variant = "default",
  size = "lg",
}: {
  kind: "analyze" | "backtest";
  symbol?: string;
  label: string;
  variant?: "default" | "outline";
  size?: "default" | "lg";
}) {
  const { status, message, busy, start } = useWorkerRequest(kind);
  const hint =
    message ??
    (status === "queued" ? (kind === "backtest" ? "Usually 10 to 25 minutes" : "Usually 1 to 2 minutes") : null);
  return (
    <div className="relative">
      <Button
        onClick={() => start(kind === "analyze" ? { symbol } : {})}
        disabled={busy}
        variant={variant}
        size={size}
        className="min-w-24"
      >
        {busy && <Loader2 className="animate-spin" aria-hidden />}
        {busy ? LABEL[status] : label}
      </Button>
      {hint && (
        <p
          role="status"
          className={`absolute top-full right-0 z-40 mt-1.5 w-max max-w-64 rounded-md bg-popover px-2 py-1 text-right text-[11px] ring-1 ring-white/10 ${
            status === "error" ? "text-down" : "text-muted-foreground"
          }`}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
