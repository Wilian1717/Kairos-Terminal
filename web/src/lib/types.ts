// Row shapes from the Supabase tables (see supabase/migrations).

import type { PlanRules } from "./kairos-rules";

export type Call = "PUMP" | "DUMP" | "SKIP";
export type Currency = "USD" | "IDR";

export interface Tp {
  n: number;
  price: number;
  hit_rate: number | null;
}

export interface Level {
  price: number;
  touches: number;
}

export interface Report {
  id: string;
  symbol: string;
  interval: string;
  candle_time: string;
  created_at: string;
  call: Call;
  p_up: number | null;
  p_down: number | null;
  confidence: number | null;
  entry: number | null;
  stop_loss: number | null;
  tps: Tp[];
  size_pct: number | null;
  atr: number | null;
  levels: { supports: Level[]; resistances: Level[] } | null;
  indicators: Record<string, number | null> | null;
  tags: { trend?: string; btc_mood?: string; volume?: string; setup?: string } | null;
  chart_explanation: string | null;
  news_summary: string | null;
  risk_notes: string[] | null;
  ai_ok: boolean;
  model_version: string | null;
  /** Where Kairos would put the stop loss and targets if you bought now (every call). */
  plan: ReportPlan | null;
  /** Set when big bad news turned a PUMP into SKIP */
  news_brake: NewsBrake | null;
  horizon_hours: number | null;
  paused: boolean;
  low_liquidity: boolean;
  scheduled: boolean;
}

export interface ReportPlan {
  stop: number;
  tps: number[];
  // What Kairos's rules need to make the same kind of plan at another price
  // (saved on checks from 20 Dec 2026 on)
  entry?: number;
  atr?: number;
  swing_lows?: number[];
  levels?: number[];
  rules?: PlanRules;
}

/** The headline that stopped a buy, and what Kairos had said before it. */
export interface NewsBrake {
  title: string;
  url: string | null;
  source: string | null;
  published_at: string | null;
  sentiment: number | null;
  importance: number | null;
  type: string | null;
  was?: { call: Call; confidence: number | null; stop_loss: number | null; tps: Tp[]; size_pct: number | null };
}

export interface NewsItem {
  id: string;
  report_id: string;
  title: string;
  url: string | null;
  source: string | null;
  published_at: string | null;
  sentiment: number | null;
  importance: number | null;
  type: string | null;
}

export interface Settings {
  owner_id: string;
  currency: Currency;
  risk_pct: number;
  loss_limit_streak: number;
  pause_hours: number;
  watchlist: string[];
}

export interface Account {
  id: string;
  name: string;
  /** auto: Kairos trades it by itself. manual: you trade it by hand. */
  kind: "auto" | "manual";
  start_balance_usd: number;
  risk_pct: number;
  start_at: string;
  status: "active" | "paused";
  paused_until: string | null;
  equity_multiplier: number;
}

export interface Fill {
  time: string;
  kind: string;
  price: number;
  frac: number;
  fee: number;
}

export interface Trade {
  id: string;
  account_id: string;
  report_id: string | null;
  symbol: string;
  opened_at: string;
  entry: number;
  stop: number;
  tps: number[];
  size_pct: number;
  confidence: number | null;
  status: "open" | "closed";
  fills: Fill[];
  tp_hits: boolean[];
  closed_at: string | null;
  exit_reason: "stop" | "breakeven" | "tp5" | "time" | "manual" | null;
  r_multiple: number | null;
  pnl_pct: number | null;
  setup: string | null;
  btc_mood: string | null;
  big_news: boolean;
  cause_tags: string[] | null;
  why_text: string | null;
  /** kairos: opened by Kairos. manual: opened by you. */
  source: "kairos" | "manual";
  tp_fracs: number[] | null;
  /** null = no time limit (your own trades) */
  time_limit_hours: number | null;
  /** when you pressed "Sell now" */
  close_requested_at: string | null;
  /** market: bought at the price of that moment. limit: your "buy at a price" order was reached. */
  entry_kind: "market" | "limit";
}

/** A "buy at a price" order: bought when the price falls to limit_price. */
export interface PracticeOrder {
  id: string;
  account_id: string;
  symbol: string;
  limit_price: number;
  amount_usd: number;
  stop: number;
  tps: number[];
  tp_fracs: number[] | null;
  placed_at: string;
  expires_at: string;
  status: "waiting" | "filled" | "cancelled" | "expired";
  checked_until: string | null;
  filled_at: string | null;
  fill_price: number | null;
  trade_id: string | null;
  cancelled_at: string | null;
  note: string | null;
  kairos: KairosAtEntry | null;
}

/** Kairos's answer for a hot coin, from the chart alone (no news, no AI). */
export interface HotKairos {
  call: Call;
  confidence: number | null;
  p_up: number | null;
  p_down: number | null;
  candle_time: string;
  /** one of the coins Kairos learned from */
  trained_on: boolean;
}

export interface HotCoin {
  symbol: string;
  price: number;
  /** 0.05 = +5% in 24 hours */
  change_24h: number | null;
  quote_volume: number;
  /** traded today ÷ a usual day */
  volume_ratio: number;
  news_count: number;
  headlines: { title: string; url: string | null; source: string | null; published_at: string | null }[];
  why: string | null;
  why_at: string | null;
  kairos: HotKairos | null;
}

export interface HotList {
  id: string;
  created_at: string;
  coins: HotCoin[];
  scanned: number;
  headlines: number;
}

export interface HotPick {
  id: string;
  symbol: string;
  listed_at: string;
  price: number;
  change_24h: number | null;
  volume_ratio: number | null;
  news_count: number | null;
  call: Call | null;
  price_after: number | null;
  change_after: number | null;
  scored_at: string | null;
}

export interface NewsBrakeRow {
  id: string;
  report_id: string;
  symbol: string;
  created_at: string;
  headline: NewsBrake;
  resolved_at: string | null;
  outcome: "loss_avoided" | "win_missed" | "neither" | null;
}

/** Kairos's view of a coin at the moment you bought it (saved with your trade). */
export interface KairosAtEntry {
  report_id: string;
  call: Call;
  confidence: number | null;
  created_at: string;
  stop: number | null;
  tps: number[];
  /** Kairos's stop loss and targets for a buy at that moment, for any call */
  plan?: { stop: number; tps: number[] } | null;
  /** true when the plan is Kairos's rules applied at another price (not its check's own plan) */
  replanned?: boolean;
}

export interface Snapshot {
  id: string;
  kind: "entry" | "update" | "exit";
  taken_at: string;
  data: Record<string, unknown>;
}

export interface GroupStat {
  trades: number;
  win_rate: number;
  expectancy_r: number;
}

export interface Metrics {
  trades: number;
  win_rate?: number;
  avg_win_r?: number;
  avg_loss_r?: number;
  expectancy_r?: number;
  expectancy_ci?: [number, number] | null;
  profit_factor?: number | null;
  total_return?: number;
  max_drawdown?: number;
  longest_losing_streak?: number;
  tp_hit_rates?: (number | null)[];
  avg_size_pct?: number;
  exit_reasons?: Record<string, number>;
  enough_data?: boolean;
  open_trades?: number;
  equity_multiplier?: number;
  equity_curve?: { time: string; equity: number }[];
  dump_accuracy?: number | null;
  dump_warnings?: number;
  paused_until?: string | null;
  buy_and_hold?: { total_return: number; max_drawdown: number } | null;
}

export interface PerformanceSnapshot {
  id: string;
  account_id: string;
  created_at: string;
  metrics: Metrics;
  patterns: Record<string, Record<string, GroupStat>>;
}

export interface BacktestResult {
  interval: string;
  symbols: string[];
  period: { start: string; end: string };
  costs: { fee_rate: number; slippage: number };
  metrics: Metrics;
  per_coin: Record<string, Metrics>;
  by_confidence: Record<string, Metrics>;
  dump: { warnings: number; accuracy: number | null };
  calibration: { bucket: string; n: number; predicted: number; actual_up: number }[];
  buy_and_hold: { total_return: number; max_drawdown: number; per_coin: Record<string, number> };
  edge_status: "proven" | "not_proven";
  calibration_method?: string;
  runtime_s?: number;
}

export interface BacktestRun {
  id: string;
  created_at: string;
  params: Record<string, unknown>;
  metrics: BacktestResult;
  equity_curve: { time: string; equity: number }[];
}

export interface ModelVersion {
  id: string;
  version: string;
  created_at: string;
  active: boolean;
  edge_status: "proven" | "not_proven";
  metrics: Partial<BacktestResult>;
}

/** One row of the live report card: graded regular checks, per call and "chance of up" group. */
export interface CheckGrade {
  call: Call;
  /** 0: under 30%, 1: 30-40%, 2: 40-50%, 3: 50-55%, 4: 55-60%, 5: 60% or more */
  bucket: number;
  n: number;
  predicted: number;
  went_up: number;
  went_down: number;
  first_at: string;
  last_at: string;
}

export interface Run {
  id: string;
  workflow: string;
  started_at: string;
  finished_at: string | null;
  status: "running" | "ok" | "error";
}

export interface AnalysisRequest {
  id: string;
  kind: "analyze" | "backtest";
  symbol: string | null;
  status: "queued" | "running" | "done" | "error";
  error: string | null;
  result_id: string | null;
  created_at: string;
}

/** A headline the hourly news watch read for a coin in an open trade, with the AI's scores.
 *  level is set only for news big enough to warn about. */
export interface WatchedNews {
  id: string;
  created_at: string;
  symbol: string;
  title: string;
  url: string | null;
  source: string | null;
  published_at: string;
  sentiment: number | null;
  importance: number | null;
  type: string | null;
  level: "bad" | "big" | "good" | null;
}
