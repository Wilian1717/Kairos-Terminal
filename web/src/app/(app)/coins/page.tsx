import CoinsTable, { type KairosCall } from "@/components/coins-table";
import { PageTitle } from "@/components/panel";
import { DEFAULT_WATCHLIST, getLatestReports, getMoney, getSettings } from "@/lib/data";

export const metadata = { title: "Coins · Kairos" };

export default async function CoinsPage() {
  const [settings, m, reports] = await Promise.all([getSettings(), getMoney(), getLatestReports()]);
  const watchlist = settings.watchlist.length ? settings.watchlist : DEFAULT_WATCHLIST;
  // Kairos's latest call on every coin it has checked (only these few fields go to the browser)
  const calls: Record<string, KairosCall> = Object.fromEntries(
    reports.map((r) => [r.symbol, { call: r.call, lowLiquidity: r.low_liquidity }]),
  );
  return (
    <>
      <PageTitle
        title="Coins"
        sub="Every coin you can buy with USDT on Binance, with live prices. Tap a coin to see its chart, ask Kairos about it, and practice trading it. Tap the star to add it to your favorites."
      />
      <CoinsTable watchlist={watchlist} calls={calls} currency={m.currency} rate={m.rate} />
    </>
  );
}
