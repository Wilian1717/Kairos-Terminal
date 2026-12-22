import "server-only";

import { cache } from "react";

import { createClient } from "@/lib/supabase/server";
import type {
  Account,
  KairosAtEntry,
  BacktestRun,
  CheckGrade,
  Currency,
  HotList,
  HotPick,
  ModelVersion,
  NewsBrakeRow,
  NewsItem,
  PerformanceSnapshot,
  PracticeOrder,
  Report,
  Run,
  Settings,
  Snapshot,
  Trade,
  WatchedNews,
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

/** The live report card: a few totals rows, made by the database from every marked check. */
export const getCheckGrades = cache(async (): Promise<CheckGrade[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("check_grades").select("*");
  return (data as CheckGrade[] | null) ?? [];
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

// One read per kind: the hourly and 4-hourly runs would push the weekly one
// out of a single "newest runs" list within a day
const WORKFLOWS = ["analyze", "paper", "retrain", "backtest"];

export const getLastRuns = cache(async (): Promise<Record<string, Run>> => {
  const supabase = await createClient();
  const rows = await Promise.all(
    WORKFLOWS.map((w) =>
      supabase
        .from("runs")
        .select("id, workflow, started_at, finished_at, status")
        .eq("workflow", w)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ),
  );
  const out: Record<string, Run> = {};
  for (const { data } of rows) if (data) out[(data as Run).workflow] = data as Run;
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

/** Your "buy at a price" orders, newest first: waiting ones and recently finished ones. */
export const getOrders = cache(async (accountId: string): Promise<PracticeOrder[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("practice_orders")
    .select("*")
    .eq("account_id", accountId)
    .order("placed_at", { ascending: false })
    .limit(30);
  return (data as PracticeOrder[] | null) ?? [];
});

/** Orders still waiting for their price. They hold money aside, so the free money counts them. */
export const getWaitingOrders = cache(async (accountId: string): Promise<PracticeOrder[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("practice_orders")
    .select("*")
    .eq("account_id", accountId)
    .eq("status", "waiting")
    .order("placed_at", { ascending: false });
  return (data as PracticeOrder[] | null) ?? [];
});

/** Free practice money: the account value minus open trades and waiting orders. */
export async function getMoneyLeft(acc: Account) {
  const [open, waiting] = await Promise.all([getOpenTrades(acc.id), getWaitingOrders(acc.id)]);
  const value = acc.start_balance_usd * acc.equity_multiplier;
  const used = open.reduce((s, t) => s + t.size_pct, 0);
  const reserved = waiting.reduce((s, o) => s + o.amount_usd, 0);
  return { value, open, waiting, used, reserved, free: Math.max(0, (1 - used) * value - reserved) };
}

/** The newest hot coins list (made every hour by the worker). */
export const getHotList = cache(async (): Promise<HotList | null> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("hot_lists")
    .select("id, created_at, coins, scanned, headlines")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as HotList | null) ?? null;
});

/** Every coin that was on the hot list, with its price 24 hours later once known. */
export const getHotPicks = cache(async (): Promise<HotPick[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("hot_picks").select("*").order("listed_at", { ascending: false }).limit(1000);
  return (data as HotPick[] | null) ?? [];
});

/** Each time big bad news stopped a buy, and how it turned out. */
export const getNewsBrakes = cache(async (): Promise<NewsBrakeRow[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("news_brakes")
    .select("id, report_id, symbol, created_at, headline, resolved_at, outcome")
    .order("created_at", { ascending: false })
    .limit(500);
  return (data as NewsBrakeRow[] | null) ?? [];
});

/** Main paper account value, for the top bar chip and position sizes. */
export async function getMainBalanceUsd(): Promise<number> {
  const main = kairosMain(await getAccounts());
  return main ? main.start_balance_usd * main.equity_multiplier : 1000;
}

export interface CheckRow {
  symbol: string;
  call: Report["call"];
  candle_time: string;
  created_at: string;
  low_liquidity: boolean;
}

/** Kairos's regular 4-hour checks since a time (not the ones you asked for), newest first. */
export const getRecentChecks = cache(async (sinceIso: string): Promise<CheckRow[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("reports")
    .select("symbol, call, candle_time, created_at, low_liquidity")
    .eq("scheduled", true)
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(300);
  return (data as CheckRow[] | null) ?? [];
});

export interface CheckStats {
  total: number;
  pump: number;
  dump: number;
  /** the highest "chance of going up" in those checks (0 to 1) */
  bestUp: number | null;
}

/** How Kairos's regular checks went since a time: why it did or didn't buy. */
export const getCheckStats = cache(async (sinceIso: string): Promise<CheckStats> => {
  const supabase = await createClient();
  const base = () =>
    supabase
      .from("reports")
      .select("id", { count: "exact", head: true })
      .eq("scheduled", true)
      .eq("low_liquidity", false)
      .gte("created_at", sinceIso);
  const [all, pump, dump, best] = await Promise.all([
    base(),
    base().eq("call", "PUMP"),
    base().eq("call", "DUMP"),
    supabase
      .from("reports")
      .select("p_up")
      .eq("scheduled", true)
      .eq("low_liquidity", false)
      .gte("created_at", sinceIso)
      .not("p_up", "is", null)
      .order("p_up", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  return { total: all.count ?? 0, pump: pump.count ?? 0, dump: dump.count ?? 0, bestUp: best.data?.p_up ?? null };
});

/** News watch warnings (big news on coins in open trades) since a time, newest first. */
export const getNewsAlerts = cache(async (sinceIso: string): Promise<WatchedNews[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("watched_news")
    .select("*")
    .not("level", "is", null)
    .gte("published_at", sinceIso)
    .order("published_at", { ascending: false })
    .limit(100);
  return (data as WatchedNews[] | null) ?? [];
});

/** Every headline the news watch read about one coin since a time (for a trade's page). */
export const getWatchedNews = cache(async (symbol: string, sinceIso: string): Promise<WatchedNews[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("watched_news")
    .select("*")
    .eq("symbol", symbol)
    .gte("published_at", sinceIso)
    .order("published_at", { ascending: false })
    .limit(200);
  return (data as WatchedNews[] | null) ?? [];
});
