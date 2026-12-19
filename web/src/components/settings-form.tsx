"use client";

import { useActionState } from "react";

import { saveSettings } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Currency } from "@/lib/types";

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default function SettingsForm({
  watchlist,
  riskPct,
  lossLimit,
  pauseHours,
  currency,
  accountId,
  startBalance,
}: {
  watchlist: string[];
  riskPct: number;
  lossLimit: number;
  pauseHours: number;
  currency: Currency;
  accountId: string | null;
  startBalance: string;
}) {
  const [state, action, pending] = useActionState(saveSettings, null);
  return (
    <form action={action} className="flex flex-col gap-5">
      <Field id="watchlist" label="Favorite coins" hint="Up to 15 coins, separated by commas, like BTC, ETH, SOL. Kairos checks them every 4 hours. You can also tap the star on any coin.">
        <Input id="watchlist" name="watchlist" defaultValue={watchlist.map((s) => s.replace(/USDT$/, "")).join(", ")} required />
      </Field>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field id="risk_pct" label="Risk per trade (%)" hint="How much of your money you accept to lose on one trade if the stop loss is hit. 1% is a common safe choice.">
          <Input id="risk_pct" name="risk_pct" type="number" step="0.1" min="0.1" max="5" defaultValue={+(riskPct * 100).toFixed(2)} required />
        </Field>
        <Field id="loss_limit_streak" label="Break after this many losses" hint="Losing practice trades in a row before Kairos takes a break.">
          <Input id="loss_limit_streak" name="loss_limit_streak" type="number" min="1" max="20" defaultValue={lossLimit} required />
        </Field>
        <Field id="pause_hours" label="Break length (hours)" hint="How long the break lasts. 48 hours = 2 days.">
          <Input id="pause_hours" name="pause_hours" type="number" min="1" max="720" defaultValue={pauseHours} required />
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="currency" label="Currency" hint="Show money in US dollars or rupiah. Rupiah uses the Bank Indonesia rate.">
          <select id="currency" name="currency" defaultValue={currency} className={selectClass}>
            <option value="USD">USD</option>
            <option value="IDR">IDR</option>
          </select>
        </Field>
        {accountId && (
          <Field id="start_balance" label={`Starting practice money (${currency})`} hint="The pretend amount the Main practice account starts with.">
            <Input id="start_balance" name="start_balance" inputMode="decimal" defaultValue={startBalance} required />
          </Field>
        )}
      </div>
      {accountId && (
        <>
          <input type="hidden" name="account_id" value={accountId} />
          <input type="hidden" name="balance_currency" value={currency} />
          <input type="hidden" name="start_balance_initial" value={startBalance} />
        </>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving" : "Save settings"}
        </Button>
        {state && <p className={`text-sm ${state.ok ? "text-up" : "text-down"}`}>{state.message}</p>}
      </div>
    </form>
  );
}
