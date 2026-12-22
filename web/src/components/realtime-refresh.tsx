"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { getBrowserClient } from "@/lib/supabase/browser";

const TABLES = ["reports", "paper_trades", "performance_snapshots", "analysis_requests", "practice_orders", "hot_lists", "watched_news"];

/** Listens to Supabase Realtime and refreshes the page data when the worker
 *  writes something new. No polling (spec 13.7). */
export default function RealtimeRefresh() {
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 800); // several rows arrive together: refresh once
    };
    // Start after the page has settled, so Realtime never slows the first load
    const start = setTimeout(async () => {
      const supabase = await getBrowserClient();
      if (cancelled) return;
      const channel = supabase.channel("kairos-live");
      for (const table of TABLES) {
        channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
      }
      channel.subscribe();
      cleanup = () => void supabase.removeChannel(channel);
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(start);
      if (timer) clearTimeout(timer);
      cleanup?.();
    };
  }, [router]);

  return null;
}
