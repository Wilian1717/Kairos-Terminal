import Link from "next/link";

import { KairosMark } from "@/components/shell/kairos-mark";

/** "KAIROS TERMINAL" in Geist Mono with the gold clock mark (spec 13.6). */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Kairos Terminal home">
      <KairosMark className="size-5 shrink-0" />
      {!compact && <span className="num text-[13px] font-medium tracking-[0.18em] text-foreground">KAIROS TERMINAL</span>}
    </Link>
  );
}
