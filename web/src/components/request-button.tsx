"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { getBrowserClient } from "@/lib/supabase/browser";

type Status = "idle" | "sending" | "queued" | "running" | "done" | "error";

const LABEL: Record<Status, string> = {
  idle: "",
  sending: "Sending",
  queued: "Queued",
  running: "Running",
  done: "Done",
  error: "Failed",
};

/** Analyze / Backtest button (spec 13.4). The API route starts a GitHub
 *  workflow; this button then follows the request row through Realtime. */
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
  const router = useRouter();
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);

  useEffect(() => {
    if (!requestId) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    const apply = (row: { status: Status; error: string | null }) => {
      if (cancelled) return;
      setStatus(row.status);
      if (row.status === "done") {
        setMessage(kind === "backtest" ? "Backtest finished. Results are below." : null);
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
          (payload) => apply(payload.new as { status: Status; error: string | null }),
        )
        .subscribe(async (state) => {
          if (state !== "SUBSCRIBED") return;
          // In case the worker changed the row before we started listening
          const { data } = await supabase.from("analysis_requests").select("status, error").eq("id", requestId).single();
          if (data && data.status !== "queued") apply(data as { status: Status; error: string | null });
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

  async function start() {
    setStatus("sending");
    setMessage(null);
    try {
      const res = await fetch(`/api/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kind === "analyze" ? { symbol } : {}),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
      setRequestId(body.id);
      setStatus("queued");
    } catch (e) {
      setStatus("error");
      setMessage(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  const busy = status === "sending" || status === "queued" || status === "running";
  const hint =
    message ??
    (status === "queued" ? (kind === "backtest" ? "Usually 10 to 25 minutes" : "Usually 1 to 2 minutes") : null);
  return (
    <div className="relative">
      <Button onClick={start} disabled={busy} variant={variant} size={size} className="min-w-24">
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
