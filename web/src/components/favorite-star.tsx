"use client";

import { Star } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";

import { toggleFavorite } from "@/app/(app)/actions";

/** Star a coin: starred coins are your watchlist, which Kairos checks every 4 hours. */
export function FavoriteStar({ symbol, starred, size = "md" }: { symbol: string; starred: boolean; size?: "sm" | "md" }) {
  const [on, setOn] = useOptimistic(starred);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const coin = symbol.replace(/USDT$/, "");
  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        disabled={pending}
        aria-pressed={on}
        aria-label={on ? `Remove ${coin} from favorites` : `Add ${coin} to favorites`}
        title={on ? "Favorite: Kairos checks it every 4 hours. Click to remove." : "Add to favorites: Kairos will check it every 4 hours."}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setError(null);
          start(async () => {
            setOn(!on);
            const res = await toggleFavorite(symbol);
            if (!res.ok) setError(res.message);
          });
        }}
        className={`rounded-md p-1 transition-colors hover:bg-raised ${on ? "text-gold" : "text-muted-foreground hover:text-foreground"}`}
      >
        <Star className={size === "sm" ? "size-3.5" : "size-4.5"} fill={on ? "currentColor" : "none"} aria-hidden />
      </button>
      {error && (
        <span role="alert" className="text-xs text-down">
          {error}
        </span>
      )}
    </span>
  );
}
