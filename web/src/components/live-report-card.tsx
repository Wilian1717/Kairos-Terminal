import { dateOnly, pct } from "@/lib/format";
import type { BacktestResult, Call, CheckGrade } from "@/lib/types";

/** A row with fewer checks than this can be far off, so it is shown grey. */
const FEW = 30;
/** Before this many marked checks the card is "early days" (about 2 weeks of checks). */
export const CARD_READY = 500;

const BUCKETS = ["Under 30%", "30% to 40%", "40% to 50%", "50% to 55%", "55% to 60%", "60% or more"];
const CALLS: Call[] = ["PUMP", "SKIP", "DUMP"];
const CALL_COLOR: Record<Call, string> = { PUMP: "text-up", DUMP: "text-down", SKIP: "text-muted-foreground" };

interface Line {
  n: number;
  predicted: number;
  up: number;
  down: number;
}

/** Adds rows together, weighting each average by its number of checks. */
function merge(rows: CheckGrade[]): Line {
  const n = rows.reduce((a, r) => a + r.n, 0);
  const avg = (f: (r: CheckGrade) => number) => (n ? rows.reduce((a, r) => a + r.n * f(r), 0) / n : 0);
  return { n, predicted: avg((r) => r.predicted), up: avg((r) => r.went_up), down: avg((r) => r.went_down) };
}

export function gradeSummary(grades: CheckGrade[]) {
  const firstAt = grades.reduce<string | null>((a, g) => (a == null || g.first_at < a ? g.first_at : a), null);
  return {
    total: grades.reduce((a, g) => a + g.n, 0),
    firstAt,
    byCall: Object.fromEntries(CALLS.map((c) => [c, merge(grades.filter((g) => g.call === c))])) as Record<Call, Line>,
    byBucket: BUCKETS.map((_, i) => merge(grades.filter((g) => g.bucket === i))),
  };
}

/** The tests' "really went up" in the same groups (the tests split 60%+ in three, merged here). */
function testBuckets(calibration: BacktestResult["calibration"] | undefined) {
  const out = BUCKETS.map(() => ({ n: 0, sum: 0 }));
  for (const c of calibration ?? []) {
    const lo = Number(c.bucket.split("-")[0]);
    const i = lo < 0.3 ? 0 : lo < 0.4 ? 1 : lo < 0.5 ? 2 : lo < 0.55 ? 3 : lo < 0.6 ? 4 : 5;
    out[i].n += c.n;
    out[i].sum += c.n * c.actual_up;
  }
  return out.map((b) => ({ n: b.n, up: b.n ? b.sum / b.n : null }));
}

/** A share of checks; grey when it comes from only a few. */
function Share({ x, n }: { x: number; n: number }) {
  if (!n) return <span className="text-muted-foreground">n/a</span>;
  return <span className={n < FEW ? "text-muted-foreground" : ""}>{pct(x, 0)}</span>;
}

/** The live report card: every regular check, marked 16 hours later, next to the tests. */
export function LiveReportCard({ grades, calibration }: { grades: CheckGrade[]; calibration?: BacktestResult["calibration"] }) {
  const s = gradeSummary(grades);
  if (!s.total) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing marked yet. Each regular check is marked about 20 hours after it is made: 4 hours for its bar to close, then 16
        hours to see what the price did.
      </p>
    );
  }
  const tests = testBuckets(calibration);
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm">
        <span className="num">{s.total.toLocaleString("en-US")}</span> regular {s.total === 1 ? "check" : "checks"} marked since{" "}
        {dateOnly(s.firstAt)}.
        {s.total < CARD_READY && (
          <span className="text-muted-foreground">
            {" "}
            Early days: wait for about {CARD_READY} (about 2 weeks) before reading much into this. Small numbers jump around a lot.
          </span>
        )}
      </p>

      <div className="overflow-x-auto">
        <h3 className="mb-2 text-xs text-muted-foreground">What the price did in the 16 hours after each answer</h3>
        <table className="num w-full min-w-[340px] text-sm">
          <thead>
            <tr className="text-left align-bottom text-xs text-muted-foreground">
              <th className="pb-2 font-normal">Kairos said</th>
              <th className="pb-2 text-right font-normal">Checks</th>
              <th className="pb-2 text-right font-normal">Up first</th>
              <th className="pb-2 text-right font-normal">Down first</th>
              <th className="pb-2 text-right font-normal">Neither</th>
            </tr>
          </thead>
          <tbody className="[&_td]:py-1.5">
            {CALLS.map((c) => {
              const l = s.byCall[c];
              return (
                <tr key={c} className="border-t border-border">
                  <td className={`font-sans font-medium ${CALL_COLOR[c]}`}>{c}</td>
                  <td className="text-right">{l.n.toLocaleString("en-US")}</td>
                  <td className="text-right">
                    <Share x={l.up} n={l.n} />
                  </td>
                  <td className="text-right">
                    <Share x={l.down} n={l.n} />
                  </td>
                  <td className="text-right">
                    <Share x={Math.max(0, 1 - l.up - l.down)} n={l.n} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted-foreground">A good PUMP goes up first more often than down first.</p>
      </div>

      <div className="overflow-x-auto">
        <h3 className="mb-2 text-xs text-muted-foreground">Are the chances honest in real life?</h3>
        <table className="num w-full min-w-[340px] text-sm">
          <thead>
            <tr className="text-left align-bottom text-xs text-muted-foreground">
              <th className="pb-2 font-normal">Chance of up</th>
              <th className="pb-2 text-right font-normal">Checks</th>
              <th className="pb-2 text-right font-normal">Average said</th>
              <th className="pb-2 text-right font-normal">Really went up</th>
              <th className="pb-2 text-right font-normal">In the tests</th>
            </tr>
          </thead>
          <tbody className="[&_td]:py-1.5">
            {BUCKETS.map((label, i) => {
              const l = s.byBucket[i];
              if (!l.n && !tests[i].n) return null;
              return (
                <tr key={label} className="border-t border-border">
                  <td className="font-sans">{label}</td>
                  <td className="text-right">{l.n.toLocaleString("en-US")}</td>
                  <td className="text-right">
                    <Share x={l.predicted} n={l.n} />
                  </td>
                  <td className="text-right">
                    <Share x={l.up} n={l.n} />
                  </td>
                  <td className="text-right">
                    <Share x={tests[i].up ?? 0} n={tests[i].n} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted-foreground">
          Honest chances: Really went up is close to Average said. The last column is how often the price really went up in the
          tests on past prices.
        </p>
      </div>

      <p className="text-xs text-muted-foreground">
        Grey numbers come from fewer than {FEW} checks, so they can be far off. Only the regular checks of big coins count, each coin
        and time once. Checks you start yourself with Analyze now are left out, so the card is the same whenever you press it.
      </p>
    </div>
  );
}
