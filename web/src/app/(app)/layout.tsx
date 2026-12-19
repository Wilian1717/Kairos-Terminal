import { LogOut } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import AnalyzeButton from "@/components/analyze-button";
import CurrencyToggle from "@/components/currency-toggle";
import RealtimeRefresh from "@/components/realtime-refresh";
import Search from "@/components/search";
import { LastRun } from "@/components/shell/last-run";
import { Logo } from "@/components/shell/logo";
import NavLinks from "@/components/shell/nav-links";
import { getAccounts, getLastRuns, getMoney, getSettings, kairosMain, myAccount } from "@/lib/data";
import { dateOnly, money } from "@/lib/format";

import { signOut } from "./actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const [settings, m, accounts, runs] = await Promise.all([getSettings(), getMoney(), getAccounts(), getLastRuns()]);
  // Top bar: your own practice money if you have an account, else Kairos's
  const chipAcc = myAccount(accounts) ?? kairosMain(accounts);
  const chipMine = chipAcc?.kind === "manual";
  const balance = chipAcc ? chipAcc.start_balance_usd * chipAcc.equity_multiplier : 1000;
  const fxNote = m.fxDate
    ? `1 USD = Rp ${m.rate.toLocaleString("en-US")} (Bank Indonesia, ${dateOnly(m.fxDate)})`
    : "USD to IDR rate not loaded yet";

  return (
    <div className="min-h-dvh md:pl-56">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-border bg-background px-3 py-5 md:flex">
        <div className="px-2 pb-6">
          <Logo />
        </div>
        <NavLinks variant="side" />
        <div className="mt-auto flex flex-col gap-4 px-2">
          <LastRun runs={runs} />
          <form action={signOut}>
            <button type="submit" className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
              <LogOut className="size-3.5" aria-hidden /> Log out
            </button>
          </form>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background px-4 md:px-6">
        <div className="md:hidden">
          <Logo compact />
        </div>
        <Search watchlist={settings.watchlist} currency={m.currency} rate={m.rate} />
        <div className="hidden lg:block">
          <LastRun runs={runs} compact />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Suspense fallback={null}>
            <AnalyzeButton fallback={settings.watchlist[0] ?? "BTCUSDT"} />
          </Suspense>
          <Link
            href={chipMine ? "/practice" : "/kairos"}
            className="num hidden rounded-lg bg-raised px-3 py-1.5 text-xs hover:text-gold sm:inline"
            title={chipMine ? "Your practice money (pretend)" : "Kairos's practice money (pretend)"}
          >
            <span className="text-muted-foreground">{chipMine ? "My practice " : "Kairos "}</span>
            {money(balance, m.currency, m.rate)}
          </Link>
          <CurrencyToggle currency={m.currency} fxNote={fxNote} />
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-5 pb-24 md:px-6 md:pb-10">
        {children}
        <footer className="mt-10 border-t border-border pt-4 text-xs text-muted-foreground">
          Kairos is an analysis tool, not financial advice.
          {m.currency === "IDR" && " Prices on local exchanges can differ a bit from Binance."}{" "}
          Charts by TradingView Lightweight Charts.
        </footer>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background md:hidden" aria-label="Main">
        <NavLinks variant="tabs" />
      </nav>
      <RealtimeRefresh />
    </div>
  );
}
