import Link from "next/link";

/** "KAIROS TERMINAL" in Geist Mono with a small gold mark (spec 13.6). */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Kairos Terminal home">
      <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
        {/* An hourglass: Kairos, the right moment */}
        <path d="M6 3h12M6 21h12M7 3c0 5 10 7 10 18M17 3c0 5-10 7-10 18" fill="none" stroke="#C8A24A" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {!compact && <span className="num text-[13px] font-medium tracking-[0.18em] text-foreground">KAIROS TERMINAL</span>}
    </Link>
  );
}
