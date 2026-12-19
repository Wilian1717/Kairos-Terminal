import { NextResponse } from "next/server";

import { SYMBOL_RE } from "@/lib/data";
import { dispatchRequest } from "@/lib/dispatch";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const symbol = String(body?.symbol ?? "").toUpperCase();
  if (!SYMBOL_RE.test(symbol)) {
    return NextResponse.json({ error: "Symbol must look like SOLUSDT" }, { status: 400 });
  }
  return dispatchRequest({ kind: "analyze", symbol, workflow: "analyze.yml", inputs: { symbol } });
}
