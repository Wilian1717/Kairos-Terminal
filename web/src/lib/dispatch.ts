import "server-only";

import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

const MAX_PER_HOUR = 10;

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
