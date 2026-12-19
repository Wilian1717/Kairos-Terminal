"use client";

import { useState } from "react";

/** A coin's logo, served from this site (public/coins). Shows the first
 *  letter when there is no logo for that coin. */
export function CoinIcon({ symbol, size = 20, className = "" }: { symbol: string; size?: number; className?: string }) {
  const base = symbol.replace(/USDT$/, "");
  const [missing, setMissing] = useState(false);
  if (missing || !/^[A-Z0-9]{1,15}$/.test(base)) {
    return (
      <span
        aria-hidden
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-raised font-medium text-muted-foreground ${className}`}
        style={{ width: size, height: size, fontSize: size * 0.45 }}
      >
        {base.slice(0, 1)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny local SVGs, nothing to optimize
    <img
      src={`/coins/${base}.svg`}
      alt=""
      aria-hidden
      width={size}
      height={size}
      loading="lazy"
      onError={() => setMissing(true)}
      className={`shrink-0 ${className}`}
    />
  );
}
