"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-xl border border-border bg-card p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-medium">Something went wrong</h1>
        <p className="text-sm text-muted-foreground">The page could not load its data. This is often a short network problem.</p>
      </div>
      <Button onClick={reset} variant="outline" size="lg">
        Try again
      </Button>
    </div>
  );
}
