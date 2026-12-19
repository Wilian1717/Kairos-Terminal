"use client";

import { Search as SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CoinIcon } from "@/components/coin-icon";
import { FavoriteStar } from "@/components/favorite-star";
import { price } from "@/lib/format";
import type { Currency } from "@/lib/types";

const SYMBOL_RE = /^[A-Z0-9]{2,15}USDT$/;
const BIG_COIN_USD = 50_000_000; // same as the worker: smaller coins get no call

interface Market {
  symbol: string;
  price: number;
  change: number; // 24h, %
  volume: number; // 24h, in USDT
}

// All Binance USDT coins, fetched once per visit when the search first opens
let marketsPromise: Promise<Market[]> | null = null;
function loadMarkets(): Promise<Market[]> {
  marketsPromise ??= fetch("https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI")
    .then((r) => (r.ok ? r.json() : []))
    .then((rows: { symbol: string; lastPrice: string; openPrice: string; quoteVolume: string }[]) =>
      rows
        .filter((t) => SYMBOL_RE.test(t.symbol) && +t.quoteVolume > 0)
        .map((t) => ({
          symbol: t.symbol,
          price: +t.lastPrice,
          change: +t.openPrice ? (+t.lastPrice / +t.openPrice - 1) * 100 : 0,
          volume: +t.quoteVolume,
        }))
        .sort((a, b) => b.volume - a.volume),
    )
    .catch(() => {
      marketsPromise = null; // try again next time
      return [];
    });
  return marketsPromise;
}

/** Ctrl+K coin search: every Binance USDT coin, with a star to add it to favorites.
 *  Uses the native <dialog>, so no extra library. */
export default function Search({ watchlist, currency, rate }: { watchlist: string[]; currency: Currency; rate: number }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [markets, setMarkets] = useState<Market[]>([]);

  const open = () => {
    dialog.current?.showModal();
    loadMarkets().then(setMarkets);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        dialog.current?.showModal();
        loadMarkets().then(setMarkets);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const typed = q.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const base = typed.replace(/USDT$/, "");
  const bySymbol = new Map(markets.map((x) => [x.symbol, x]));
  const fav = new Set(watchlist);

  let list: string[];
  if (!base) {
    const popular = markets.filter((x) => !fav.has(x.symbol)).slice(0, 12).map((x) => x.symbol);
    list = [...watchlist, ...popular];
  } else {
    // Exact coin first, then coins starting with the text, then the rest; favorites before others
    const rank = (s: string) => {
      const b = s.replace(/USDT$/, "");
      return (b === base ? 0 : b.startsWith(base) ? 1 : 2) * 2 + (fav.has(s) ? 0 : 1);
    };
    const all = new Set([...watchlist, ...markets.map((x) => x.symbol)]);
    list = [...all].filter((s) => s.replace(/USDT$/, "").includes(base)).sort((a, b) => rank(a) - rank(b)).slice(0, 30);
    const exact = `${base}USDT`;
    if (!list.includes(exact) && SYMBOL_RE.test(exact) && !markets.length) list.unshift(exact);
  }

  const go = (s: string) => {
    dialog.current?.close();
    setQ("");
    router.push(`/coin/${s}`);
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="flex h-9 items-center gap-2 rounded-lg bg-raised px-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <SearchIcon className="size-4" aria-hidden />
        <span className="hidden sm:inline">Search coin</span>
        <kbd className="num ml-2 hidden rounded bg-background px-1.5 py-0.5 text-[10px] md:inline">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(94vw,480px)] rounded-xl bg-popover p-0 text-foreground ring-1 ring-white/10 backdrop:bg-black/60"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (list[0]) go(list[0]);
          }}
        >
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Coin, like SOL or PEPE"
            className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none placeholder:text-muted-foreground"
          />
        </form>
        <p className="px-4 pt-2 text-[11px] text-muted-foreground">
          {base ? "Tap a coin to open it." : "Your favorites, then the most traded coins."} Tap ☆ to add a coin to your favorites:
          they show on the dashboard and Kairos checks them every 4 hours.
        </p>
        <ul className="max-h-96 overflow-auto p-2">
          {list.map((s) => {
            const x = bySymbol.get(s);
            const small = x != null && x.volume < BIG_COIN_USD;
            return (
              <li key={s} className="flex items-center gap-1 rounded-lg hover:bg-raised">
                <button type="button" onClick={() => go(s)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left">
                  <CoinIcon symbol={s} size={24} />
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm font-medium">
                      {s.replace(/USDT$/, "")} <span className="font-normal text-muted-foreground">/ USDT</span>
                    </span>
                    {small && <span className="text-[10px] text-muted-foreground">Small coin: Kairos gives no call</span>}
                  </span>
                  {x && (
                    <span className="num ml-auto flex flex-col items-end text-xs">
                      <span>{price(x.price, currency, rate)}</span>
                      <span className={x.change >= 0 ? "text-up" : "text-down"}>
                        {x.change >= 0 ? "+" : ""}
                        {x.change.toFixed(2)}%
                      </span>
                    </span>
                  )}
                </button>
                <span className="pr-2">
                  <FavoriteStar symbol={s} starred={fav.has(s)} size="sm" />
                </span>
              </li>
            );
          })}
          {base && !list.length && <li className="px-3 py-2 text-sm text-muted-foreground">No coin called {base} on Binance.</li>}
        </ul>
      </dialog>
    </>
  );
}
