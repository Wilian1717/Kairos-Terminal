"use client";

import { useState, useTransition } from "react";

import { cancelOrder } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";

/** Cancel a waiting "buy at a price" order. */
export default function CancelOrderButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending || !!result?.ok}
        onClick={() =>
          start(async () => {
            setResult(await cancelOrder(id));
          })
        }
      >
        {pending ? "Checking the price" : "Cancel order"}
      </Button>
      {result && (
        <span role="status" className={`max-w-72 text-right text-xs ${result.ok ? "text-muted-foreground" : "text-down"}`}>
          {result.message}
        </span>
      )}
    </span>
  );
}
