import { NextResponse } from "next/server";

import { SYMBOL_RE } from "@/lib/data";
import { autoCheckShortcut, dispatchRequest } from "@/lib/dispatch";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const symbol = String(body?.symbol ?? "").toUpperCase();
  if (!SYMBOL_RE.test(symbol)) {
    return NextResponse.json({ error: "Symbol must look like SOLUSDT" }, { status: 400 });
  }
  // auto: the Trade page checks an out-of-date coin by itself
  if (body?.auto === true) {
    const shortcut = await autoCheckShortcut(symbol);
    if (shortcut) return shortcut;
  }
  return dispatchRequest({ kind: "analyze", symbol, workflow: "analyze.yml", inputs: { symbol } });
}
