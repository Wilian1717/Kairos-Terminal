import Link from "next/link";

/** Tabs at the top of the Kairos trades pages. */
export function KairosTabs({ active }: { active: "trades" | "tests" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`rounded-lg px-3 py-1.5 text-sm ${on ? "bg-raised font-medium" : "text-muted-foreground hover:text-foreground"}`}
    >
      {label}
    </Link>
  );
  return (
    <nav className="mb-4 flex gap-1" aria-label="Kairos trades sections">
      {tab("/kairos", "Live trades", active === "trades")}
      {tab("/kairos/tests", "Tests and report card", active === "tests")}
    </nav>
  );
}
