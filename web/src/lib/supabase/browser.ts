"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

// The browser client is only needed for Realtime. It's loaded on demand so it
// doesn't count toward the first page load (spec 13.7).
let clientPromise: Promise<SupabaseClient> | null = null;

export function getBrowserClient(): Promise<SupabaseClient> {
  if (!clientPromise) {
    clientPromise = import("@supabase/ssr").then(({ createBrowserClient }) =>
      createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!),
    );
  }
  return clientPromise;
}
