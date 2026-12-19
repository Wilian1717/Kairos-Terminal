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
