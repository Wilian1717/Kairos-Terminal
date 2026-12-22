"use client";

import { BookOpen, Bot, Coins, LayoutDashboard, Settings, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// short: for the phone's bottom menu, where 6 buttons share the width
const ITEMS = [
  { href: "/", label: "Dashboard", short: "Dashboard", icon: LayoutDashboard },
  { href: "/coins", label: "Coins", short: "Coins", icon: Coins },
  { href: "/kairos", label: "Kairos trades", short: "Kairos", icon: Bot },
  { href: "/practice", label: "My practice", short: "Practice", icon: UserRound },
  { href: "/guide", label: "Guide", short: "Guide", icon: BookOpen },
  { href: "/settings", label: "Settings", short: "Settings", icon: Settings },
];

function isActive(path: string, href: string) {
  if (href === "/") return path === "/";
  // A coin's own page belongs to the Coins list
  if (href === "/coins") return path.startsWith("/coin");
  return path.startsWith(href);
}

export default function NavLinks({ variant }: { variant: "side" | "tabs" }) {
  const path = usePathname();
  if (variant === "tabs") {
    return (
      <ul className="grid grid-cols-6">
        {ITEMS.map(({ href, short, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${active ? "text-gold" : "text-muted-foreground"}`}
              >
                <Icon className="size-5" aria-hidden />
                {short}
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
