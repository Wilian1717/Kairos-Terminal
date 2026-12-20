import { BacktestResults, Label } from "@/components/backtest-results";
import { KairosTabs } from "@/components/kairos-tabs";
import { PageTitle, Panel } from "@/components/panel";
import { LiveReportCard } from "@/components/live-report-card";
import RequestButton from "@/components/request-button";
import { getAccounts, getBacktests, getCheckGrades, getModelVersions, getMoney, kairosMain } from "@/lib/data";
import { dateTime, riskX, signedPct } from "@/lib/format";

export const metadata = { title: "Tests and report card · Kairos" };

export default async function KairosTestsPage() {
  const [accounts, m, backtests, models, grades] = await Promise.all([
    getAccounts(),
    getMoney(),
    getBacktests(6),
    getModelVersions(),
    getCheckGrades(),
  ]);
  const active = models.find((v) => v.active) ?? null;
  const main = kairosMain(accounts);
  const latest = backtests[0] ?? null;

  return (
    <>
      <PageTitle
        title="Kairos trades"
        sub="How Kairos's checks really turned out, and how it would have done if it had followed its own calls in past years. A quick way to see if it has any skill."
      />
      <KairosTabs active="tests" />

      <Panel id="report-card" title={<Label text="Live report card" term="reportCard" />}>
        <LiveReportCard grades={grades} calibration={active?.metrics?.calibration} />
      </Panel>

      <Panel
        className="mt-4"
        title={<Label text="Test on past prices" term="backtest" />}
        action={<RequestButton kind="backtest" label="Run a test" variant="outline" />}
      >
        {latest ? (
          <BacktestResults run={latest} startUsd={main?.start_balance_usd ?? 1000} currency={m.currency} rate={m.rate} />
        ) : (
          <p className="text-sm text-muted-foreground">No test yet. Run one to see how Kairos would have done in past years.</p>
        )}
        {backtests.length > 1 && (
          <div className="mt-6 overflow-x-auto">
            <h3 className="mb-2 text-xs text-muted-foreground">Earlier tests</h3>
            <table className="num w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">When</th>
                  <th className="pb-2 font-normal">Started by</th>
                  <th className="pb-2 text-right font-normal">Trades</th>
                  <th className="pb-2 text-right font-normal">Average result</th>
                  <th className="pb-2 text-right font-normal">Profit</th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-1.5">
                {backtests.slice(1).map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="text-muted-foreground">{dateTime(r.created_at)}</td>
                    <td className="font-sans text-muted-foreground">{r.params?.source === "retrain" ? "Weekly update" : "You"}</td>
                    <td className="text-right">{r.metrics?.metrics?.trades ?? 0}</td>
                    <td className="text-right">{riskX(r.metrics?.metrics?.expectancy_r)}</td>
                    <td className="text-right">{signedPct(r.metrics?.metrics?.total_return)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Kairos versions" className="mt-4">
        {models.length === 0 ? (
          <p className="text-sm text-muted-foreground">No version yet. Kairos learns its first one on Monday.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-normal">Version</th>
                  <th className="pb-2 font-normal">Status</th>
                  <th className="pb-2 text-right font-normal">Test trades</th>
                  <th className="pb-2 text-right font-normal">Average result</th>
                  <th className="pb-2 text-right font-normal">Proven?</th>
                </tr>
              </thead>
              <tbody className="[&_td]:py-1.5">
                {models.map((v) => (
                  <tr key={v.id} className="border-t border-border">
                    <td>{v.version}</td>
                    <td className="font-sans">{v.active ? <span className="text-gold">In use</span> : <span className="text-muted-foreground">Old</span>}</td>
                    <td className="text-right">{v.metrics?.metrics?.trades ?? "n/a"}</td>
                    <td className="text-right">{riskX(v.metrics?.metrics?.expectancy_r)}</td>
                    <td className="text-right font-sans">{v.edge_status === "proven" ? <span className="text-up">Yes</span> : "Not yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Every Monday, Kairos re-learns from the newest prices and makes a new version.</p>
      </Panel>
    </>
  );
}
