import Link from "next/link";

/** "KAIROS TERMINAL" in Geist Mono with the Kairos logo (spec 13.6). */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Kairos Terminal home">
      {/* eslint-disable-next-line @next/next/no-img-element -- one tiny local image, nothing to optimize */}
      <img src="/kairos-logo-small.png" alt="" width={24} height={24} className="size-6 shrink-0" />
      {!compact && <span className="num text-[13px] font-medium tracking-[0.18em] text-foreground">KAIROS TERMINAL</span>}
    </Link>
  );
}
