"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { SYMBOL_RE, getFx } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { Currency } from "@/lib/types";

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
  revalidatePath("/paper");
  return { ok: true, message: `Made "${name}". It starts trading from the next PUMP call.` };
}

export async function toggleAccount(form: FormData) {
  const { supabase } = await requireUser();
  const id = String(form.get("id") ?? "");
  const status = form.get("status") === "active" ? "paused" : "active";
  await supabase.from("paper_accounts").update({ status }).eq("id", id);
  revalidatePath("/paper");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
