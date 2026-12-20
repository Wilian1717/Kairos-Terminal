// Number and time formatting. Money is stored in USD; IDR uses the latest
// Bank Indonesia rate from the fx_rates table (spec 13.5).

import type { Currency } from "./types";

export const TIME_ZONE = "Asia/Jakarta"; // times are shown in WIB

function decimalsFor(usd: number): number {
  const a = Math.abs(usd);
  if (a >= 10) return 2;
  if (a >= 1) return 3;
  if (a >= 0.01) return 4;
  return 6;
}

/** Smallest price step worth showing, for chart price scales. */
export function priceStep(usd: number): number {
  return 10 ** -decimalsFor(usd);
}

/** A coin price, converted to IDR when that is the chosen currency. */
export function price(usd: number | null | undefined, currency: Currency, rate: number): string {
  if (usd == null || Number.isNaN(usd)) return "n/a";
  if (currency === "IDR") {
    const idr = usd * rate;
    const d = idr >= 100 ? 0 : idr >= 1 ? 2 : 4;
    return "Rp " + idr.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  const d = decimalsFor(usd);
  return "$" + usd.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** An amount of money (balance, position size). */
export function money(usd: number | null | undefined, currency: Currency, rate: number): string {
  if (usd == null || Number.isNaN(usd)) return "n/a";
  if (currency === "IDR") return "Rp " + Math.round(usd * rate).toLocaleString("en-US");
  return "$" + usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** A big amount, short, like $136.61M or Rp 2.24T (24-hour volume). */
export function compactMoney(usd: number | null | undefined, currency: Currency, rate: number): string {
  if (usd == null || Number.isNaN(usd)) return "n/a";
  const v = currency === "IDR" ? usd * rate : usd;
  const unit = currency === "IDR" ? "Rp " : "$";
  const [div, suffix] = v >= 1e12 ? [1e12, "T"] : v >= 1e9 ? [1e9, "B"] : v >= 1e6 ? [1e6, "M"] : v >= 1e3 ? [1e3, "K"] : [1, ""];
  return unit + (v / div).toLocaleString("en-US", { minimumFractionDigits: suffix ? 2 : 0, maximumFractionDigits: 2 }) + suffix;
}

/** Plain number with fixed decimals (for chart labels). */
export function plain(usd: number, currency: Currency, rate: number): string {
  if (currency === "IDR") {
    const idr = usd * rate;
    return idr.toLocaleString("en-US", { maximumFractionDigits: idr >= 100 ? 0 : 2 });
  }
  const d = decimalsFor(usd);
  return usd.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function pct(x: number | null | undefined, digits = 1): string {
  if (x == null || Number.isNaN(x)) return "n/a";
  return (x * 100).toFixed(digits) + "%";
}

export function signedPct(x: number | null | undefined, digits = 2): string {
  if (x == null || Number.isNaN(x)) return "n/a";
  const v = x * 100;
  return (v > 0 ? "+" : "") + v.toFixed(digits) + "%";
}

/** A trade result in units of risk: 1x = what hitting the stop loss costs. */
export function riskX(x: number | null | undefined): string {
  if (x == null || Number.isNaN(x)) return "n/a";
  return (x > 0 ? "+" : "") + x.toFixed(2) + "× risk";
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "n/a";
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso)) + " WIB"
  );
}

/** Only the time of day, like "15:07 WIB". */
export function clock(ms: number): string {
  return (
    new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(
      new Date(ms),
    ) + " WIB"
  );
}

/** A small share, with enough decimals to never show 0.0% for something above zero. */
export function smallPct(x: number | null | undefined): string {
  if (x == null || Number.isNaN(x)) return "n/a";
  if (x === 0) return "0%";
  if (Math.abs(x) >= 0.001) return pct(x, 1);
  if (Math.abs(x) >= 0.0001) return pct(x, 2);
  return "less than 0.01%";
}

export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return "n/a";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function coin(symbol: string): string {
  return symbol.replace(/USDT$/, "");
}

export function words(tag: string | null | undefined): string {
  return (tag ?? "").replace(/_/g, " ");
}

/** Money with a + or - sign, for profits and losses. */
export function signedMoney(usd: number | null | undefined, currency: Currency, rate: number): string {
  if (usd == null || Number.isNaN(usd)) return "n/a";
  const s = money(Math.abs(usd), currency, rate);
  if (Math.abs(usd) < 0.005) return s;
  return (usd > 0 ? "+" : "-") + s;
}

/** How long between two times, like "18 h" or "2 days 4 h". */
export function duration(fromIso: string, toIso: string): string {
  const mins = Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  if (h < 48) return `${h} h${mins % 60 && h < 10 ? ` ${mins % 60} min` : ""}`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}

/** An amount of coins, like "4.9901". */
export function coins(n: number): string {
  const d = n >= 1000 ? 0 : n >= 1 ? 4 : 6;
  return n.toLocaleString("en-US", { maximumFractionDigits: d });
}
