import "server-only";

import { NextResponse } from "next/server";

import { isStale } from "@/lib/checks";
import { createClient } from "@/lib/supabase/server";

const MAX_PER_HOUR = 10;
const REUSE_MINUTES = 15;

/** Start a GitHub Actions workflow on main. Returns the GitHub status code, or
 *  null when the server has no token (then the hourly run picks the work up). */
export async function dispatchWorkflow(workflow: string, inputs?: Record<string, string>): Promise<number | null> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo) return null;
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(inputs ? { ref: "main", inputs } : { ref: "main" }),
    cache: "no-store",
  });
  return res.status;
}

/** Shared logic of POST /api/analyze and /api/backtest (spec 13.4):
 *  login check, rate limit, request row, then GitHub workflow_dispatch. */
export async function dispatchRequest(opts: {
  kind: "analyze" | "backtest";
  symbol: string | null;
  workflow: string;
  inputs: Record<string, string>;
  params?: Record<string, unknown>;
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo) {
    // Only the logged-in owner sees this, so it can name the missing setting
    const missing = [!token && "GITHUB_DISPATCH_TOKEN", !repo && "GITHUB_REPO"].filter(Boolean).join(" and ");
    return NextResponse.json({ error: `Setup needed: add ${missing} in Vercel, then redeploy.` }, { status: 500 });
  }

  // Rate limit: count this user's requests in the last hour
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from("analysis_requests")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_PER_HOUR) {
    return NextResponse.json({ error: "Limit reached: 10 requests per hour. Try again later." }, { status: 429 });
  }

  const { data: row, error } = await supabase
    .from("analysis_requests")
    .insert({ kind: opts.kind, symbol: opts.symbol, params: opts.params ?? {} })
    .select("id")
    .single();
  if (error || !row) return NextResponse.json({ error: "Could not create the request" }, { status: 500 });

  const status = await dispatchWorkflow(opts.workflow, { ...opts.inputs, request_id: row.id });
  if (status == null || status < 200 || status >= 300) {
    await supabase
      .from("analysis_requests")
      .update({ status: "error", error: `GitHub said ${status}`, finished_at: new Date().toISOString() })
      .eq("id", row.id);
    return NextResponse.json({ error: `Could not start the worker (GitHub ${status})` }, { status: 502 });
  }
  return NextResponse.json({ id: row.id }, { status: 202 });
}

/** For a check the Trade page starts by itself: nothing to do when the check is
 *  already up to date, and a check already running for this coin is reused.
 *  Returns null when a new check is needed. */
export async function autoCheckShortcut(symbol: string): Promise<NextResponse | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const { data: rep } = await supabase
    .from("latest_reports")
    .select("candle_time, interval, plan, low_liquidity")
    .eq("symbol", symbol)
    .maybeSingle();
  // Route handlers run once per request, so reading the clock here is fine
  if (rep && !isStale(rep, Date.now())) return NextResponse.json({ fresh: true }, { status: 200 });

  const since = new Date(Date.now() - REUSE_MINUTES * 60 * 1000).toISOString();
  const { data: running } = await supabase
    .from("analysis_requests")
    .select("id")
    .eq("kind", "analyze")
    .eq("symbol", symbol)
    .in("status", ["queued", "running"])
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return running ? NextResponse.json({ id: running.id }, { status: 202 }) : null;
}
