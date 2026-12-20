"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { useWorkerRequest } from "@/components/request-button";
import { Button } from "@/components/ui/button";
import type { CheckState } from "@/lib/checks";
import { coin } from "@/lib/format";

/** Kairos's analyzer for one coin: the "Analyze now" button, "Kairos is checking",
 *  and the automatic check when the last one is out of date.
 *  Used on the Trade it myself page and on each open trade's page. */
export default function CheckStatus({ symbol, check, waitingForRegular }: { symbol: string; check: CheckState; waitingForRegular: boolean }) {
  const { status, message, busy, start } = useWorkerRequest("analyze");
  const [waiting, setWaiting] = useState(waitingForRegular);

  useEffect(() => {
    if (!check.stale) return;
    const timer = setTimeout(
      () => {
        setWaiting(false);
        // One automatic check per coin and 4-hour bar, so a reload (or the other page) never asks twice
        const key = `kairos-auto-check:${check.guardKey}`;
        try {
          if (sessionStorage.getItem(key)) return;
          sessionStorage.setItem(key, "1");
        } catch {
          return; // no storage: leave it to the button
        }
        void start({ symbol, auto: true });
      },
      Math.max(0, check.autoAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [check.stale, check.autoAt, check.guardKey, symbol, start]);

  const name = coin(symbol);
  return (
    <div className="flex flex-col gap-2">
      {busy ? (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-entry/10 px-3 py-2 text-sm text-entry">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
          <span>
            Kairos is checking {name} now. This takes about 1 to 2 minutes, and this page updates by itself.
          </span>
        </p>
      ) : check.stale && waiting ? (
        <p className="rounded-lg bg-raised px-3 py-2 text-sm text-muted-foreground">
          A new 4-hour bar just closed. Kairos&apos;s regular check of your favorites runs in a few minutes, and this page
          updates by itself.
        </p>
      ) : check.stale && check.reason ? (
        <p className="rounded-lg bg-raised px-3 py-2 text-sm text-muted-foreground">{check.reason}</p>
      ) : null}
      {status === "error" && message && (
        <p role="alert" className="text-sm text-down">
          {message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => start({ symbol })}>
          <RefreshCw className="size-3.5" aria-hidden /> Analyze {name} now
        </Button>
        <span className="text-xs text-muted-foreground">
          A fresh check with the newest prices and news. It never buys or sells anything.
        </span>
      </div>
    </div>
  );
}
