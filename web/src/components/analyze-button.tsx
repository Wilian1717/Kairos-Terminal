"use client";

import { usePathname, useSearchParams } from "next/navigation";

import RequestButton from "./request-button";

const SYMBOL_RE = /^[A-Z0-9]{2,15}USDT$/;

/** Top bar Analyze button: works on the coin that is open (dashboard ?s= or /coin/X). */
export default function AnalyzeButton({ fallback }: { fallback: string }) {
  const path = usePathname();
  const params = useSearchParams();
  let symbol: string | null = null;
  if (path === "/") symbol = (params.get("s") ?? fallback).toUpperCase();
  else if (path.startsWith("/coin/")) symbol = decodeURIComponent(path.split("/")[2] ?? "").toUpperCase();
  if (!symbol || !SYMBOL_RE.test(symbol)) return null;
  // key: a new coin starts with a fresh button state
  return <RequestButton key={symbol} kind="analyze" symbol={symbol} size="default" label={`Analyze ${symbol.replace(/USDT$/, "")}`} />;
}
