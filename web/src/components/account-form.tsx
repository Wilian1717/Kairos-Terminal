"use client";

import { useActionState } from "react";

import { createAccount } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Currency } from "@/lib/types";

/** A new paper account: the "simulation amount" (spec 13.1). */
export default function AccountForm({ currency }: { currency: Currency }) {
  const [state, action, pending] = useActionState(createAccount, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Name</Label>
          <Input id="name" name="name" maxLength={40} placeholder="Small account" required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="start_balance">Start balance ({currency})</Label>
          <Input
            id="start_balance"
            name="start_balance"
            inputMode="decimal"
            placeholder={currency === "IDR" ? "10,000,000" : "1,000"}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="risk_pct">Risk per trade (%)</Label>
          <Input id="risk_pct" name="risk_pct" type="number" step="0.1" min="0.1" max="5" defaultValue={1} required />
        </div>
      </div>
      <input type="hidden" name="currency" value={currency} />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" size="lg" disabled={pending}>
          {pending ? "Creating" : "Create account"}
        </Button>
        {state && <p className={`text-sm ${state.ok ? "text-up" : "text-down"}`}>{state.message}</p>}
      </div>
    </form>
  );
}
