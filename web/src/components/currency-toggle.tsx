"use client";

import { useTransition } from "react";

import { setCurrency } from "@/app/(app)/actions";
import type { Currency } from "@/lib/types";

export default function CurrencyToggle({ currency, fxNote }: { currency: Currency; fxNote: string }) {
  const [pending, start] = useTransition();
  return (
    <div
      className={`flex rounded-lg bg-raised p-0.5 text-xs ${pending ? "opacity-60" : ""}`}
      role="group"
      aria-label="Currency"
      title={fxNote}
    >
      {(["USD", "IDR"] as Currency[]).map((c) => (
        <button
          key={c}
          type="button"
          disabled={pending}
          aria-pressed={currency === c}
          onClick={() => start(() => setCurrency(c))}
          className={`num rounded-md px-2 py-1 transition-colors ${
            currency === c ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
