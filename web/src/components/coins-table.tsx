"use client";

import { ArrowDown, ArrowUp, Search as SearchIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { CallBadge } from "@/components/call-badge";
import { CoinIcon } from "@/components/coin-icon";
import { FavoriteStar } from "@/components/favorite-star";
import { coin, compactMoney, price } from "@/lib/format";
import { BIG_COIN_USD, loadMarkets, type Market } from "@/lib/markets";
import type { Call, Currency } from "@/lib/types";

/** Coins that only follow the dollar or another money: nothing to trade on. */
const PEGGED = new Set([
  "USDC", "FDUSD", "TUSD", "USDP", "DAI", "BUSD", "USDE", "USD1", "PYUSD", "RLUSD", "BFUSD", "XUSD", "USDS", "AEUR", "EUR", "EURI", "GBP",
]);
const PAGE = 50;
/** Live prices arrive every second; the list redraws at most this often so it stays smooth. */
const REDRAW_MS = 2000;

type Tab = "all" | "big" | "favorites";
type SortKey = "volume" | "change" | "price" | "name";

export interface KairosCall {
  call: Call;
  lowLiquidity: boolean;
}

/** Live prices for every coin: one Binance stream with all of them (public data, no key). */
function useAllPrices(): Market[] {
  const [markets, setMarkets] = useState<Market[]>([]);
  useEffect(() => {
    let cancelled = false;
    const waiting = new Map<string, { price: number; open: number; volume: number }>();
    loadMarkets().then((m) => {
      if (!cancelled) setMarkets(m);
    });
    const ws = new WebSocket("wss://data-stream.binance.vision/ws/!miniTicker@arr");
    ws.onmessage = (ev) => {
      const rows = JSON.parse(ev.data) as { s: string; c: string; o: string; q: string }[];
      if (!Array.isArray(rows)) return;
      for (const r of rows) waiting.set(r.s, { price: +r.c, open: +r.o, volume: +r.q });
    };
    const timer = setInterval(() => {
      if (!waiting.size) return;
      const batch = new Map(waiting);
      waiting.clear();
      setMarkets((prev) =>
        prev.map((x) => {
          const u = batch.get(x.symbol);
          return u ? { ...x, price: u.price, change: u.open ? (u.price / u.open - 1) * 100 : 0, volume: u.volume } : x;
        }),
      );
    }, REDRAW_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
      ws.close();
    };
  }, []);
  return markets;
}

function SortButton({ k, label, sort, desc, onSort, className = "" }: { k: SortKey; label: string; sort: SortKey; desc: boolean; onSort: (k: SortKey) => void; className?: string }) {
  const on = sort === k;
  const Arrow = desc ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      onClick={() => onSort(k)}
      className={`inline-flex items-center gap-1 hover:text-foreground ${on ? "text-foreground" : ""} ${className}`}
      aria-label={`Sort by ${label}`}
    >
      {label}
      {on && <Arrow className="size-3" aria-hidden />}
    </button>
  );
}

export default function CoinsTable({
  watchlist,
  calls,
  currency,
  rate,
}: {
  watchlist: string[];
  calls: Record<string, KairosCall>;
  currency: Currency;
  rate: number;
}) {
  const markets = useAllPrices();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("volume");
  const [desc, setDesc] = useState(true);
  const [shown, setShown] = useState(PAGE);
  const fav = useMemo(() => new Set(watchlist), [watchlist]);

  const tradable = useMemo(() => markets.filter((x) => !PEGGED.has(coin(x.symbol))), [markets]);
  const bigCount = tradable.filter((x) => x.volume >= BIG_COIN_USD).length;
  const text = q.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/USDT$/, "");

  const list = useMemo(() => {
    let l = tradable;
    if (tab === "big") l = l.filter((x) => x.volume >= BIG_COIN_USD);
    if (tab === "favorites") l = l.filter((x) => fav.has(x.symbol));
    if (text) l = l.filter((x) => coin(x.symbol).includes(text));
    const dir = desc ? -1 : 1;
    const by: Record<SortKey, (a: Market, b: Market) => number> = {
      volume: (a, b) => (a.volume - b.volume) * dir,
      change: (a, b) => (a.change - b.change) * dir,
      price: (a, b) => (a.price - b.price) * dir,
      name: (a, b) => a.symbol.localeCompare(b.symbol) * dir,
    };
    const sorted = [...l].sort(by[sort]);
    // A typed coin's exact match goes first
    if (text) sorted.sort((a, b) => Number(coin(b.symbol) === text) - Number(coin(a.symbol) === text));
    return sorted;
  }, [tradable, tab, fav, text, sort, desc]);

  const onSort = (k: SortKey) => {
    if (k === sort) setDesc((d) => !d);
    else {
      setSort(k);
      setDesc(k !== "name"); // names A to Z, numbers biggest first
    }
    setShown(PAGE);
  };
  const tabs: { key: Tab; label: string; n: number }[] = [
    { key: "all", label: "All", n: tradable.length },
    { key: "big", label: "Big coins", n: bigCount },
    { key: "favorites", label: "Favorites", n: watchlist.length },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1" role="tablist" aria-label="Which coins">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => {
                setTab(t.key);
                setShown(PAGE);
              }}
              className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${tab === t.key ? "bg-raised text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {t.label} <span className="num text-xs text-muted-foreground">{markets.length ? t.n : ""}</span>
            </button>
          ))}
        </div>
        <label className="flex w-full items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 sm:w-64">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Find a coin, like SOL"
            aria-label="Find a coin"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>

      {tab === "big" && (
        <p className="text-xs text-muted-foreground">
          Coins traded more than {compactMoney(BIG_COIN_USD, "USD", 1)} in the last 24 hours. Kairos only gives calls on these, because
          smaller coins jump around too much to judge.
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="grid grid-cols-[2rem_minmax(0,1fr)_auto_4.5rem] items-center gap-3 border-b border-border px-3 py-2.5 text-xs text-muted-foreground sm:grid-cols-[2rem_minmax(0,1fr)_8rem_5.5rem_7rem_5.5rem]">
          <span />
          <SortButton k="name" label="Coin" sort={sort} desc={desc} onSort={onSort} />
          <SortButton k="price" label="Price" sort={sort} desc={desc} onSort={onSort} className="justify-self-end" />
          <SortButton k="change" label="24h" sort={sort} desc={desc} onSort={onSort} className="justify-self-end" />
          <span className="hidden justify-self-end sm:block">
            <SortButton k="volume" label="Traded 24h" sort={sort} desc={desc} onSort={onSort} />
          </span>
          <span className="hidden justify-self-end sm:inline" title="Kairos's latest call on this coin">
            Kairos
          </span>
        </div>

        {!markets.length ? (
          <ul aria-busy>
            {Array.from({ length: 8 }, (_, i) => (
              <li key={i} className="border-b border-border px-3 py-3 last:border-b-0">
                <div className="h-6 animate-pulse rounded bg-raised" />
              </li>
            ))}
          </ul>
        ) : !list.length ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {tab === "favorites" && !text
              ? "No favorites yet. Tap the star next to a coin to add it, and Kairos will check it every 4 hours."
              : `No coin matches "${q.trim()}". Binance may not sell it for USDT.`}
          </p>
        ) : (
          <ul>
            {list.slice(0, shown).map((x) => {
              const k = calls[x.symbol];
              const small = x.volume < BIG_COIN_USD;
              return (
                <li
                  key={x.symbol}
                  className="relative grid grid-cols-[2rem_minmax(0,1fr)_auto_4.5rem] items-center gap-3 border-b border-border px-3 py-2.5 transition-colors last:border-b-0 hover:bg-raised/60 sm:grid-cols-[2rem_minmax(0,1fr)_8rem_5.5rem_7rem_5.5rem]"
                >
                  <span className="relative z-10 flex">
                    <FavoriteStar symbol={x.symbol} starred={fav.has(x.symbol)} size="sm" />
                  </span>
                  {/* The coin's name is the link; it covers the whole row so any tap opens the coin */}
                  <Link href={`/coin/${x.symbol}`} className="flex min-w-0 items-center gap-2.5 after:absolute after:inset-0">
                    <CoinIcon symbol={x.symbol} size={24} />
                    <span className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-1.5 text-sm font-medium">
                        <span className="truncate">{coin(x.symbol)}</span>
                        {/* On a phone the Kairos column is hidden: show its PUMP or DUMP next to the name */}
                        {k && !k.lowLiquidity && k.call !== "SKIP" && (
                          <span className="sm:hidden">
                            <CallBadge call={k.call} size="sm" />
                          </span>
                        )}
                      </span>
                      <span className="num text-[11px] text-muted-foreground sm:hidden">{compactMoney(x.volume, currency, rate)}</span>
                    </span>
                  </Link>
                  <span className="num justify-self-end text-sm">{price(x.price, currency, rate)}</span>
                  <span className={`num justify-self-end text-sm ${x.change > 0 ? "text-up" : x.change < 0 ? "text-down" : "text-muted-foreground"}`}>
                    {x.change > 0 ? "+" : ""}
                    {x.change.toFixed(2)}%
                  </span>
                  <span className="num hidden justify-self-end text-sm text-muted-foreground sm:inline">{compactMoney(x.volume, currency, rate)}</span>
                  <span className="hidden justify-self-end sm:inline">
                    {k?.lowLiquidity || (small && !k) ? (
                      <span className="text-[11px] text-muted-foreground" title="Traded less than $50M a day, so Kairos gives no call">
                        Too small
                      </span>
                    ) : k ? (
                      <CallBadge call={k.call} size="sm" />
                    ) : (
                      <span className="text-[11px] text-muted-foreground" title="Open the coin and Kairos checks it for you">
                        Not checked
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {list.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="self-center rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          Show {Math.min(PAGE, list.length - shown)} more of {list.length}
        </button>
      )}
    </div>
  );
}
