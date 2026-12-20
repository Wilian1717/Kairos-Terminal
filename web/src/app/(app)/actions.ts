"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { kairosPlanFor } from "@/lib/checks";
import { DEFAULT_WATCHLIST, SYMBOL_RE, getAccounts, getFx, getMoneyLeft, myAccount } from "@/lib/data";
import { dispatchWorkflow } from "@/lib/dispatch";
import { dateTime, money, price } from "@/lib/format";
import { firstMinuteAtOrBelow, getLivePrice } from "@/lib/market";
import { createClient } from "@/lib/supabase/server";
import type { Currency, KairosAtEntry, NewsItem, PracticeOrder, Report } from "@/lib/types";

// Server Actions are public endpoints: every one checks the login first.
async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) throw new Error("Not logged in");
  return { supabase, userId };
}

export type FormState = { ok: boolean; message: string } | null;

export async function setCurrency(currency: Currency) {
  if (currency !== "USD" && currency !== "IDR") return;
  const { supabase, userId } = await requireUser();
  await supabase
    .from("settings")
    .upsert({ owner_id: userId, currency, updated_at: new Date().toISOString() }, { onConflict: "owner_id" });
  revalidatePath("/", "layout");
}

function num(form: FormData, key: string): number {
  return Number(String(form.get(key) ?? "").replace(/[, ]/g, ""));
}

export async function saveSettings(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase, userId } = await requireUser();
  const watchlist = String(form.get("watchlist") ?? "")
    .toUpperCase()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((s) => (s.endsWith("USDT") ? s : `${s}USDT`));
  const risk = num(form, "risk_pct") / 100;
  const streak = Math.round(num(form, "loss_limit_streak"));
  const pause = Math.round(num(form, "pause_hours"));
  const currency = form.get("currency") === "IDR" ? "IDR" : "USD";

  if (!watchlist.length || watchlist.length > 15 || !watchlist.every((s) => SYMBOL_RE.test(s)))
    return { ok: false, message: "Coins to watch: 1 to 15 coins, like BTC, ETH, SOL." };
  if (!(risk > 0 && risk <= 0.05)) return { ok: false, message: "Risk per trade must be between 0.1% and 5%." };
  if (!(streak >= 1 && streak <= 20)) return { ok: false, message: "Break after: pick between 1 and 20 losses." };
  if (!(pause >= 1 && pause <= 720)) return { ok: false, message: "Break length: pick between 1 and 720 hours." };

  const { error } = await supabase.from("settings").upsert(
    {
      owner_id: userId,
      watchlist: [...new Set(watchlist)],
      risk_pct: risk,
      loss_limit_streak: streak,
      pause_hours: pause,
      currency,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "owner_id" },
  );
  if (error) return { ok: false, message: "Could not save: " + error.message };

  // Start balance of the main paper account. It was shown in the currency of
  // the page (balance_currency), which may differ from a newly picked one.
  // Only saved when edited, so rounding never nudges it.
  const accountId = String(form.get("account_id") ?? "");
  const typed = String(form.get("start_balance") ?? "").trim();
  if (accountId && typed !== String(form.get("start_balance_initial") ?? "").trim()) {
    const balance = num(form, "start_balance");
    if (!(balance > 0)) return { ok: false, message: "Start balance must be above 0." };
    const { rate } = await getFx();
    const usd = form.get("balance_currency") === "IDR" ? balance / rate : balance;
    const { error: accError } = await supabase.from("paper_accounts").update({ start_balance_usd: usd }).eq("id", accountId);
    if (accError) return { ok: false, message: "Settings saved, but the balance was not: " + accError.message };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

export async function createAccount(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 40);
  const balance = num(form, "start_balance");
  const risk = num(form, "risk_pct") / 100;
  const currency = form.get("currency") === "IDR" ? "IDR" : "USD";
  if (!name) return { ok: false, message: "Give the account a name." };
  if (!(balance > 0)) return { ok: false, message: "Start balance must be above 0." };
  if (!(risk > 0 && risk <= 0.05)) return { ok: false, message: "Risk per trade must be between 0.1% and 5%." };
  const { rate } = await getFx();
  const usd = currency === "IDR" ? balance / rate : balance;
  const { error } = await supabase.from("paper_accounts").insert({ name, start_balance_usd: usd, risk_pct: risk });
  if (error) return { ok: false, message: "Could not create: " + error.message };
  revalidatePath("/kairos");
  return { ok: true, message: `Made "${name}". It starts trading from the next PUMP call.` };
}

/** Star or unstar a coin. Favorites are the watchlist: the dashboard list and
 *  the coins Kairos checks every 4 hours. */
export async function toggleFavorite(symbol: string): Promise<{ ok: boolean; message: string }> {
  const { supabase, userId } = await requireUser();
  if (!SYMBOL_RE.test(symbol)) return { ok: false, message: "Unknown coin." };
  const { data } = await supabase.from("settings").select("watchlist").maybeSingle();
  const current: string[] = (data?.watchlist as string[] | undefined) ?? DEFAULT_WATCHLIST;
  let next: string[];
  if (current.includes(symbol)) {
    if (current.length <= 1) return { ok: false, message: "Keep at least one favorite." };
    next = current.filter((s) => s !== symbol);
  } else {
    if (current.length >= 15) return { ok: false, message: "15 favorites at most. Remove one first." };
    next = [...current, symbol];
  }
  const { error } = await supabase
    .from("settings")
    .upsert({ owner_id: userId, watchlist: next, updated_at: new Date().toISOString() }, { onConflict: "owner_id" });
  if (error) return { ok: false, message: "Could not save: " + error.message };
  revalidatePath("/", "layout");
  return { ok: true, message: current.includes(symbol) ? "Removed." : "Added." };
}

// ---------------------------------------------------------------- your own practice trades

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Your own practice account. Kairos never trades in it. */
export async function createMyAccount(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  if (myAccount(await getAccounts())) return { ok: false, message: "You already have your own practice account." };
  const balance = num(form, "start_balance");
  if (!(balance > 0)) return { ok: false, message: "Starting money must be above 0." };
  const { rate } = await getFx();
  const usd = form.get("currency") === "IDR" ? balance / rate : balance;
  const { error } = await supabase
    .from("paper_accounts")
    .insert({ name: "My trades", kind: "manual", start_balance_usd: usd, risk_pct: 0.01 });
  if (error) return { ok: false, message: "Could not create: " + error.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Your practice account is ready." };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** The form's money and prices, in USD (the form shows your currency). */
async function readPlan(form: FormData) {
  const currency: Currency = form.get("currency") === "IDR" ? "IDR" : "USD";
  const { rate } = await getFx();
  const toUsd = (v: number) => (currency === "IDR" ? v / rate : v);
  return {
    currency,
    rate,
    show: (usd: number) => price(usd, currency, rate),
    amount: toUsd(num(form, "amount")),
    stop: toUsd(num(form, "stop")),
    tps: [1, 2, 3, 4, 5]
      .map((i) => String(form.get(`tp${i}`) ?? "").trim())
      .filter(Boolean)
      .map((v) => toUsd(Number(v.replace(/[, ]/g, "")))),
    toUsd,
  };
}

/** Same checks for "Buy now" and "Buy at a price": stop below the buy price, targets above it and going up. */
function planProblem(buy: number, stop: number, tps: number[], show: (usd: number) => string, what: string): string | null {
  if (!(stop > 0 && stop < buy)) return `The stop loss must be below ${what} (${show(buy)}).`;
  if (stop < buy * 0.5) return `The stop loss is more than 50% below ${what}. Pick a closer one.`;
  if (!tps.length) return "Add at least one target.";
  if (tps.some((t) => !Number.isFinite(t) || t <= buy)) return `Every target must be above ${what} (${show(buy)}).`;
  if (tps.some((t, i) => i > 0 && t <= tps[i - 1])) return "Targets must go up: target 2 above target 1, and so on.";
  if (tps[tps.length - 1] > buy * 3) return `A target is more than 3 times ${what}. Pick a closer one.`;
  return null;
}

async function latestReport(supabase: Supabase, symbol: string): Promise<Report | null> {
  const { data } = await supabase.from("latest_reports").select("*").eq("symbol", symbol).maybeSingle();
  return (data as Report | null) ?? null;
}

/** What Kairos thought about the coin, kept with your trade or order. The plan is
 *  Kairos's stop loss and targets for a buy at your buy price. */
function kairosSnapshot(rep: Report | null, buy: number): KairosAtEntry | null {
  if (!rep) return null;
  const k = kairosPlanFor(rep, buy);
  return {
    report_id: rep.id,
    call: rep.call,
    confidence: rep.confidence,
    created_at: rep.created_at,
    stop: rep.stop_loss,
    tps: rep.tps.map((t) => t.price),
    plan: k?.plan ?? null,
    replanned: k?.replanned ?? false,
  };
}

const ALREADY_OPEN = "You already have an open practice trade on this coin. Sell it first, or wait for it to finish.";
const ALREADY_WAITING = "You already have a waiting order on this coin. Cancel it first on the My practice page.";

/** Buy with pretend money at the price right now, with your own stop loss and targets. */
export async function openManualTrade(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const symbol = String(form.get("symbol") ?? "").toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return { ok: false, message: "Pick a coin first." };
  const acc = myAccount(await getAccounts());
  if (!acc) return { ok: false, message: "Start your own practice account first." };
  const { currency, rate, show, amount, stop, tps } = await readPlan(form);

  // The buy price is read here on the server, never typed in, so no trade can use hindsight
  const now = await getLivePrice(symbol);
  if (!now) return { ok: false, message: "Could not get the price right now. Try again in a minute." };
  const problem = planProblem(now, stop, tps, show, "the price now");
  if (problem) return { ok: false, message: problem };

  const { value, open, waiting, used, free } = await getMoneyLeft(acc);
  if (open.some((t) => t.symbol === symbol)) return { ok: false, message: ALREADY_OPEN };
  if (waiting.some((o) => o.symbol === symbol)) return { ok: false, message: ALREADY_WAITING };
  if (!(amount >= 1)) return { ok: false, message: `Put in at least ${money(1, currency, rate)}.` };
  if (amount > free * 1.0001)
    return { ok: false, message: `You have ${money(free, currency, rate)} free. Use less, or sell another trade first.` };

  // What Kairos thought about this coin at that moment, kept for the trade page
  const rep = await latestReport(supabase, symbol);
  const { data: newsRows } = rep
    ? await supabase.from("news_items").select("title, published_at, sentiment, importance").eq("report_id", rep.id).limit(10)
    : { data: [] };
  const news = (newsRows as Pick<NewsItem, "title" | "published_at" | "sentiment" | "importance">[] | null) ?? [];
  const ind = rep?.indicators ?? {};

  const openedAt = new Date().toISOString();
  const { data: row, error } = await supabase
    .from("paper_trades")
    .insert({
      account_id: acc.id,
      symbol,
      opened_at: openedAt,
      entry: now,
      stop,
      tps,
      size_pct: Math.min(amount / value, 1 - used),
      confidence: rep?.call === "PUMP" ? rep.confidence : null,
      setup: rep?.tags?.setup ?? null,
      btc_mood: rep?.tags?.btc_mood ?? null,
      big_news: news.some((n) => (n.importance ?? 0) >= 4),
      source: "manual",
      time_limit_hours: null,
    })
    .select("id")
    .single();
  if (error?.code === "23505") return { ok: false, message: ALREADY_OPEN };
  if (error || !row) return { ok: false, message: "Could not buy: " + (error?.message ?? "unknown error") };

  await supabase.from("trade_snapshots").insert({
    trade_id: row.id,
    kind: "entry",
    taken_at: openedAt,
    data: {
      kairos: kairosSnapshot(rep, now),
      features: ind,
      levels: rep?.levels ?? null,
      tags: rep?.tags ?? null,
      confidence: rep?.confidence ?? null,
      p_up: rep?.p_up ?? null,
      p_down: rep?.p_down ?? null,
      // Used by the "likely causes" rules when the trade ends (same rules as Kairos's trades)
      stop_atr: rep?.atr ? (now - stop) / rep.atr : null,
      move_4h_atr: ind.move_4h_atr ?? null,
      vol_z_24h: ind.vol_z_24h ?? null,
      dist_ema200: ind.dist_ema200 ?? null,
      news,
    },
  });
  revalidatePath("/practice");
  redirect(`/trades/${row.id}`);
}

const ORDER_DAYS = [1, 3, 7];

/** "Buy at a price": an order that waits until the price falls to your price.
 *  The worker checks every minute since you placed it, and buys at your price
 *  (or lower, if the price opened below it) the first minute it gets there. */
export async function placeOrder(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const symbol = String(form.get("symbol") ?? "").toUpperCase();
  if (!SYMBOL_RE.test(symbol)) return { ok: false, message: "Pick a coin first." };
  const acc = myAccount(await getAccounts());
  if (!acc) return { ok: false, message: "Start your own practice account first." };
  const { currency, rate, show, amount, stop, tps, toUsd } = await readPlan(form);
  const limit = toUsd(num(form, "limit"));
  const days = Number(form.get("days"));
  if (!ORDER_DAYS.includes(days)) return { ok: false, message: "Pick how long the order waits: 1, 3 or 7 days." };

  const now = await getLivePrice(symbol);
  if (!now) return { ok: false, message: "Could not get the price right now. Try again in a minute." };
  if (!(limit > 0 && limit < now))
    return { ok: false, message: `Your price must be below the price now (${show(now)}). To buy at the price now, pick Buy now.` };
  if (limit < now * 0.5) return { ok: false, message: "Your price is more than 50% below the price now. Pick a closer one." };
  const problem = planProblem(limit, stop, tps, show, "your price");
  if (problem) return { ok: false, message: problem };

  const { open, waiting, free } = await getMoneyLeft(acc);
  if (open.some((t) => t.symbol === symbol)) return { ok: false, message: ALREADY_OPEN };
  if (waiting.some((o) => o.symbol === symbol)) return { ok: false, message: ALREADY_WAITING };
  if (!(amount >= 1)) return { ok: false, message: `Put in at least ${money(1, currency, rate)}.` };
  if (amount > free * 1.0001)
    return { ok: false, message: `You have ${money(free, currency, rate)} free. Use less, or cancel another order first.` };

  const rep = await latestReport(supabase, symbol);
  const { error } = await supabase.from("practice_orders").insert({
    account_id: acc.id,
    symbol,
    limit_price: limit,
    amount_usd: amount,
    stop,
    tps,
    expires_at: new Date(Date.now() + days * 24 * 3600e3).toISOString(),
    kairos: kairosSnapshot(rep, limit),
  });
  if (error?.code === "23505") return { ok: false, message: ALREADY_WAITING };
  if (error) return { ok: false, message: "Could not place the order: " + error.message };
  revalidatePath("/practice");
  revalidatePath("/practice/new");
  redirect("/practice?order=placed");
}

/** Cancel a waiting order. Like on a real exchange, an order the price already
 *  reached was bought at that moment and can't be cancelled any more. */
export async function cancelOrder(id: string): Promise<{ ok: boolean; message: string }> {
  const { supabase } = await requireUser();
  if (!UUID_RE.test(id)) return { ok: false, message: "Unknown order." };
  const { data } = await supabase.from("practice_orders").select("*").eq("id", id).maybeSingle();
  const order = data as PracticeOrder | null;
  if (!order || order.status !== "waiting") return { ok: false, message: "This order has already finished." };

  const from = new Date(order.checked_until ?? order.placed_at).getTime();
  const touched = await firstMinuteAtOrBelow(order.symbol, order.limit_price, from, new Date(order.expires_at).getTime());
  if (touched === "unknown") return { ok: false, message: "Could not check the price right now. Try again in a minute." };
  if (touched != null) {
    const status = await dispatchWorkflow("paper.yml").catch(() => null);
    return {
      ok: false,
      message: `The price already reached your price at ${dateTime(new Date(touched).toISOString())}, so it was bought then. ${
        status != null && status < 300 ? "The trade shows up here in a few minutes." : "The trade shows up at the next hourly check."
      }`,
    };
  }
  const { data: rows, error } = await supabase
    .from("practice_orders")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "waiting")
    .select("id");
  if (error) return { ok: false, message: "Could not cancel: " + error.message };
  if (!rows?.length) return { ok: false, message: "This order has already finished." };
  revalidatePath("/practice");
  revalidatePath("/practice/new");
  return { ok: true, message: "Cancelled. The money is free again." };
}

/** "Sell now": mark the moment; the worker sells at the price of that minute. */
export async function sellManualTrade(_prev: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  if (!UUID_RE.test(id)) return { ok: false, message: "Unknown trade." };
  const { data, error } = await supabase
    .from("paper_trades")
    .update({ close_requested_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "open")
    .eq("source", "manual")
    .is("close_requested_at", null)
    .select("id");
  if (error) return { ok: false, message: "Could not sell: " + error.message };
  if (!data?.length) return { ok: false, message: "This trade is already finished or being sold." };
  // Ask the worker to do it now. If that fails, the hourly check still sells at this moment's price.
  const status = await dispatchWorkflow("paper.yml").catch(() => null);
  revalidatePath(`/trades/${id}`);
  revalidatePath("/practice");
  return {
    ok: true,
    message:
      status != null && status < 300
        ? "Sold at the price of this moment. The result shows up here in a few minutes."
        : "Sold at the price of this moment. The result shows up at the next hourly check.",
  };
}

export async function toggleAccount(form: FormData) {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const status = form.get("status") === "active" ? "paused" : "active";
  await supabase.from("paper_accounts").update({ status }).eq("id", id);
  revalidatePath("/kairos");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
