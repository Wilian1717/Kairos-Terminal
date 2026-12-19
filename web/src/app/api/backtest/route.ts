import { NextResponse } from "next/server";

import { dispatchRequest } from "@/lib/dispatch";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const interval = body?.interval === "1h" ? "1h" : "4h";
  if (body?.interval && !["1h", "4h"].includes(body.interval)) {
    return NextResponse.json({ error: "Interval must be 1h or 4h" }, { status: 400 });
  }
  const params = { interval };
  return dispatchRequest({
    kind: "backtest",
    symbol: null,
    workflow: "backtest.yml",
    inputs: { params: JSON.stringify(params) },
    params,
  });
}
