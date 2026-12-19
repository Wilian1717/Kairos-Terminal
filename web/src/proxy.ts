import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

// Every page and API route needs login (spec 13.8)
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
