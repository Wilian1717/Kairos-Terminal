"use client";

import { Search as SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const SYMBOL_RE = /^[A-Z0-9]{2,15}USDT$/;

/** Cmd+K / Ctrl+K coin search. Uses the native <dialog>, so no extra library. */
export default function Search({ watchlist }: { watchlist: string[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        dialog.current?.showModal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const typed = q.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const symbol = typed.endsWith("USDT") ? typed : `${typed}USDT`;
  const matches = watchlist.filter((s) => s.includes(typed));
  const go = (s: string) => {
    dialog.current?.close();
    setQ("");
    router.push(`/coin/${s}`);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="flex h-9 items-center gap-2 rounded-lg bg-raised px-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <SearchIcon className="size-4" aria-hidden />
        <span className="hidden sm:inline">Search coin</span>
        <kbd className="num ml-2 hidden rounded bg-background px-1.5 py-0.5 text-[10px] md:inline">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(92vw,420px)] rounded-xl bg-popover p-0 text-foreground ring-1 ring-white/10 backdrop:bg-black/60"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (matches[0]) go(matches[0]);
            else if (SYMBOL_RE.test(symbol)) go(symbol);
          }}
        >
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Coin, like SOL or DOGEUSDT"
            className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none placeholder:text-muted-foreground"
          />
        </form>
        <ul className="max-h-72 overflow-auto p-2">
          {matches.map((s) => (
            <li key={s}>
              <button type="button" onClick={() => go(s)} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-raised">
                {s.replace(/USDT$/, "")} <span className="text-muted-foreground">/ USDT</span>
              </button>
            </li>
          ))}
          {typed && !matches.includes(symbol) && SYMBOL_RE.test(symbol) && (
            <li>
              <button type="button" onClick={() => go(symbol)} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-raised">
                Open {symbol}
              </button>
            </li>
          )}
        </ul>
      </dialog>
    </>
  );
}
