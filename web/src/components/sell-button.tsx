"use client";

import { useActionState, useState } from "react";

import { sellManualTrade } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";

/** "Sell now" for one of your own practice trades. Asks once more before selling. */
export default function SellButton({ id, requested, size = "sm" }: { id: string; requested: boolean; size?: "sm" | "lg" }) {
  const [state, action, pending] = useActionState(sellManualTrade, null);
  const [sure, setSure] = useState(false);

  if (requested || state?.ok) {
    return (
      <span role="status" className="text-xs text-muted-foreground">
        {state?.message ?? "Sold at the price of that moment. The result shows up soon."}
      </span>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      {sure ? (
        <>
          <Button type="submit" variant="destructive" size={size} disabled={pending}>
            {pending ? "Selling" : "Yes, sell everything left"}
          </Button>
          <Button type="button" variant="ghost" size={size} onClick={() => setSure(false)} disabled={pending}>
            Cancel
          </Button>
        </>
      ) : (
        <Button type="button" variant="outline" size={size} onClick={() => setSure(true)}>
          Sell now
        </Button>
      )}
      {state && !state.ok && <span className="text-xs text-down">{state.message}</span>}
    </form>
  );
}
