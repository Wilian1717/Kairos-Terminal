"use client";

import { useActionState } from "react";

import { createMyAccount } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Currency } from "@/lib/types";

/** Starts your own practice account (only one). */
export default function MyAccountForm({ currency }: { currency: Currency }) {
  const [state, action, pending] = useActionState(createMyAccount, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="my_start_balance">Starting pretend money ({currency})</Label>
          <Input
            id="my_start_balance"
            name="start_balance"
            inputMode="decimal"
            defaultValue={currency === "IDR" ? "16,000,000" : "1,000"}
            className="num max-w-56"
            required
          />
        </div>
        <input type="hidden" name="currency" value={currency} />
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Starting" : "Start my practice account"}
        </Button>
      </div>
      {state && (
        <p role="status" className={`text-sm ${state.ok ? "text-up" : "text-down"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
