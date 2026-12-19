import "server-only";

import { cache } from "react";

import { createClient } from "@/lib/supabase/server";
import type {
  Account,
  KairosAtEntry,
  BacktestRun,
  Currency,
  ModelVersion,
  NewsItem,
  PerformanceSnapshot,
  Report,
  Run,
  Settings,
  Snapshot,
  Trade,
} from "@/lib/types";

// cache(): several components on one page can ask for the same data and the
// database is only queried once per request.

export const DEFAULT_WATCHLIST = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"];
export const SYMBOL_RE = /^[A-Z0-9]{2,15}USDT$/;

export const getUserId = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
});

export const getSettings = cache(async (): Promise<Settings> => {
  const supabase = await createClient();
  const { data } = await supabase.from("settings").select("*").maybeSingle();
  return (
    (data as Settings | null) ?? {
      owner_id: "",
      currency: "USD",
      risk_pct: 0.01,
      loss_limit_streak: 3,
      pause_hours: 48,
      watchlist: DEFAULT_WATCHLIST,
    }
  );
});

export const getFx = cache(async (): Promise<{ rate: number; date: string | null }> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("fx_rates")
    .select("date, usd_idr")
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return { rate: data?.usd_idr ?? 16000, date: data?.date ?? null };
});

export async function getMoney(): Promise<{ currency: Currency; rate: number; fxDate: string | null }> {
  const [settings, fx] = await Promise.all([getSettings(), getFx()]);
  return { currency: settings.currency, rate: fx.rate, fxDate: fx.date };
}

export const getLatestReports = cache(async (): Promise<Report[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("latest_reports").select("*");
  return (data as Report[] | null) ?? [];
});

export const getReportHistory = cache(async (symbol: string, limit = 40): Promise<Report[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("reports")
    .select("*")
    .eq("symbol", symbol)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as Report[] | null) ?? [];
});

export const getNews = cache(async (reportId: string): Promise<NewsItem[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("news_items")
    .select("*")
    .eq("report_id", reportId)
    .order("published_at", { ascending: false });
  return (data as NewsItem[] | null) ?? [];
});

export const getAccounts = cache(async (): Promise<Account[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("paper_accounts").select("*").order("created_at", { ascending: true });
  return (data as Account[] | null) ?? [];
});

/** Kairos's first account ("Main"): the one its calls and safety rules follow. */
export function kairosMain(accounts: Account[]): Account | undefined {
  return accounts.find((a) => a.kind !== "manual");
}

/** Your own practice account, where only you open trades. */
export function myAccount(accounts: Account[]): Account | undefined {
  return accounts.find((a) => a.kind === "manual");
}

export const getOpenTrades = cache(async (accountId: string): Promise<Trade[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("paper_trades")
    .select("*")
    .eq("account_id", accountId)
    .eq("status", "open")
    .order("opened_at", { ascending: false });
  return (data as Trade[] | null) ?? [];
});

export const getPerformance = cache(async (accountId: string): Promise<PerformanceSnapshot | null> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("performance_snapshots")
    .select("*")
    .eq("account_id", accountId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as PerformanceSnapshot | null) ?? null;
});

export const getTrades = cache(async (accountId: string, limit = 100): Promise<Trade[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("paper_trades")
    .select("*")
    .eq("account_id", accountId)
    .order("opened_at", { ascending: false })
    .limit(limit);
  return (data as Trade[] | null) ?? [];
});

/** Kairos's own trades on one coin (your trades are left out). */
export const getTradesForSymbol = cache(async (symbol: string): Promise<Trade[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("paper_trades")
    .select("*")
    .eq("symbol", symbol)
    .eq("source", "kairos")
    .order("opened_at", { ascending: false })
    .limit(200);
  return (data as Trade[] | null) ?? [];
});

export const getTrade = cache(async (id: string): Promise<Trade | null> => {
  const supabase = await createClient();
  const { data } = await supabase.from("paper_trades").select("*").eq("id", id).maybeSingle();
  return (data as Trade | null) ?? null;
});

/** What Kairos said when each of your trades was bought (from the entry snapshot). */
export const getKairosAtEntry = cache(async (tradeIds: string[]): Promise<Map<string, KairosAtEntry>> => {
  const out = new Map<string, KairosAtEntry>();
  if (!tradeIds.length) return out;
  const supabase = await createClient();
  const { data } = await supabase
    .from("trade_snapshots")
    .select("trade_id, kairos:data->kairos")
    .eq("kind", "entry")
    .in("trade_id", tradeIds);
  for (const r of (data as { trade_id: string; kairos: KairosAtEntry | null }[] | null) ?? []) {
    if (r.kairos) out.set(r.trade_id, r.kairos);
  }
  return out;
});

export const getSnapshots = cache(async (tradeId: string): Promise<Snapshot[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("trade_snapshots")
    .select("*")
    .eq("trade_id", tradeId)
    .order("taken_at", { ascending: true });
  return (data as Snapshot[] | null) ?? [];
});

export const getDumpResults = cache(async (symbol: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("dump_warnings")
    .select("report_id, success, resolved_at")
    .eq("symbol", symbol)
    .not("resolved_at", "is", null)
    .limit(200);
  return (data as { report_id: string; success: boolean }[] | null) ?? [];
});

export const getActiveModel = cache(async (): Promise<ModelVersion | null> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("model_versions")
    .select("id, version, created_at, active, edge_status, metrics")
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as ModelVersion | null) ?? null;
});

export const getModelVersions = cache(async (): Promise<ModelVersion[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("model_versions")
    .select("id, version, created_at, active, edge_status, metrics")
    .order("created_at", { ascending: false })
    .limit(10);
  return (data as ModelVersion[] | null) ?? [];
});

export const getBacktests = cache(async (limit = 5): Promise<BacktestRun[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("backtest_runs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as BacktestRun[] | null) ?? [];
});

export const getLastRuns = cache(async (): Promise<Record<string, Run>> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("runs")
    .select("id, workflow, started_at, finished_at, status")
    .order("started_at", { ascending: false })
    .limit(40);
  const out: Record<string, Run> = {};
  for (const r of (data as Run[] | null) ?? []) {
    if (!out[r.workflow]) out[r.workflow] = r;
  }
  return out;
});

export const getMonthlySummaries = cache(async (accountId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("monthly_summaries")
    .select("month, text")
    .eq("account_id", accountId)
    .order("month", { ascending: false })
    .limit(6);
  return (data as { month: string; text: string | null }[] | null) ?? [];
});

/** Main paper account value, for the top bar chip and position sizes. */
export async function getMainBalanceUsd(): Promise<number> {
  const main = kairosMain(await getAccounts());
  return main ? main.start_balance_usd * main.equity_multiplier : 1000;
}
