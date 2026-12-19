import { PageTitle, Panel } from "@/components/panel";
import SettingsForm from "@/components/settings-form";
import { getAccounts, getMoney, getSettings, kairosMain } from "@/lib/data";
import { dateOnly } from "@/lib/format";

export const metadata = { title: "Settings · Kairos" };

export default async function SettingsPage() {
  const [settings, accounts, m] = await Promise.all([getSettings(), getAccounts(), getMoney()]);
  const main = kairosMain(accounts) ?? null;
  const startBalance = main
    ? m.currency === "IDR"
      ? String(Math.round(main.start_balance_usd * m.rate))
      : main.start_balance_usd.toFixed(2)
    : "";

  return (
    <>
      <PageTitle title="Settings" sub="Kairos only reads public prices and news. It is not connected to any exchange account and can't move money." />
      <Panel>
        <SettingsForm
          watchlist={settings.watchlist}
          riskPct={settings.risk_pct}
          lossLimit={settings.loss_limit_streak}
          pauseHours={settings.pause_hours}
          currency={m.currency}
          accountId={main?.id ?? null}
          startBalance={startBalance}
        />
      </Panel>
      <p className="mt-4 text-xs text-muted-foreground">
        {m.fxDate
          ? `USD to IDR: Rp ${m.rate.toLocaleString("en-US")} per dollar, Bank Indonesia rate of ${dateOnly(m.fxDate)}.`
          : "The USD to IDR rate loads with the next hourly check."}
      </p>
    </>
  );
}
