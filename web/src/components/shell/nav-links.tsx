"use client";

import { BookOpen, FlaskConical, LayoutDashboard, LineChart, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/performance", label: "Results", icon: LineChart },
  { href: "/paper", label: "Practice", icon: FlaskConical },
  { href: "/guide", label: "Guide", icon: BookOpen },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(path: string, href: string) {
  if (href === "/") return path === "/" || path.startsWith("/coin");
  if (href === "/performance") return path.startsWith("/performance") || path.startsWith("/trades");
  return path.startsWith(href);
}

export default function NavLinks({ variant }: { variant: "side" | "tabs" }) {
  const path = usePathname();
  if (variant === "tabs") {
    return (
      <ul className="grid grid-cols-5">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <li key={href}>
              <Link
                href={href}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${active ? "text-gold" : "text-muted-foreground"}`}
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ul className="flex flex-col gap-0.5">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        const active = isActive(path, href);
        return (
          <li key={href}>
            <Link
              href={href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                active ? "bg-raised text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className={`size-4 ${active ? "text-gold" : ""}`} aria-hidden />
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
