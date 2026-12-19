import Link from "next/link";

import { CallBadge } from "@/components/call-badge";
import { PageTitle, Panel } from "@/components/panel";
import { GLOSSARY } from "@/lib/glossary";

export const metadata = { title: "Guide · Kairos" };

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="flex flex-col gap-3 text-sm leading-relaxed">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3">
          <span className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-raised text-xs text-gold">{i + 1}</span>
          <span className="pt-0.5">{it}</span>
        </li>
      ))}
    </ol>
  );
}

export default function GuidePage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageTitle title="Guide" sub="Everything on this site, explained from zero. No trading knowledge needed." />

      <Panel title="What Kairos does">
        <div className="flex flex-col gap-3 text-sm leading-relaxed">
          <p>
            Kairos watches a few big coins and, every 4 hours, asks one question: <em>will the price make a big move in the next 16
            hours?</em> It answers with numbers it computes from the chart, then an AI explains those numbers in plain words.
          </p>
          <p>
            It also practices with <strong>pretend money</strong>, so you can see whether its calls would really make money, without
            risking anything. It is not connected to any exchange and can never buy, sell or move your real money.
          </p>
        </div>
      </Panel>

      <Panel title="The three answers">
        <ul className="flex flex-col gap-4 text-sm leading-relaxed">
          <li className="flex gap-3">
            <span className="w-16 shrink-0">
              <CallBadge call="PUMP" size="sm" />
            </span>
            <span>{GLOSSARY.pump.text}</span>
          </li>
          <li className="flex gap-3">
            <span className="w-16 shrink-0">
              <CallBadge call="DUMP" size="sm" />
            </span>
            <span>{GLOSSARY.dump.text}</span>
          </li>
          <li className="flex gap-3">
            <span className="w-16 shrink-0">
              <CallBadge call="SKIP" size="sm" />
            </span>
            <span>{GLOSSARY.skip.text} No trade is better than a bad trade.</span>
          </li>
        </ul>
      </Panel>

      <Panel title="Reading a PUMP call">
        <Steps
          items={[
            <>
              <strong>Buy at</strong>: the price to buy at.
            </>,
            <>
              <strong>Stop loss</strong>: if the price falls to here, sell everything. This keeps a bad trade small.
            </>,
            <>
              <strong>Targets 1 to 5</strong>: when the price rises to each one, sell a piece (30%, 25%, 20%, 15%, 10%) and keep the
              profit. After target 1, the stop loss moves up to the buy price, so the rest of the trade can&apos;t lose.
            </>,
            <>
              <strong>Reached before</strong>: how often each target was reached in tests on past prices. Target 1 is reached most
              often.
            </>,
            <>
              <strong>Money to put in</strong>: sized so that hitting the stop loss loses only 1% of your money. You can change the 1%
              in Settings.
            </>,
          ]}
        />
      </Panel>

      <Panel title="How practice trading works">
        <Steps
          items={[
            "Every 4 hours Kairos checks your favorite coins (the ones with a star ☆; find more with Search coin). When a coin gets PUMP, it pretend-buys right away.",
            "Every hour it checks the price and pretend-sells pieces when a target or the stop loss is reached.",
            "After 3 days it sells whatever is left.",
            "Fees are included, so the results are like the real thing.",
            <>
              Results appear on the <Link href="/kairos" className="text-gold hover:underline">Kairos trades</Link> page. Click any
              trade to see why it won or lost.
            </>,
            "The Analyze button never opens a practice trade. Otherwise you could press it until it said PUMP, and the test wouldn't be fair.",
          ]}
        />
        <p className="mt-4 text-sm text-muted-foreground">
          Kairos is picky, so most answers are SKIP and practice trades can be rare. Wait for at least 30 finished trades before
          believing the results either way.
        </p>
      </Panel>

      <Panel title="Trading by yourself">
        <Steps
          items={[
            <>
              On the <Link href="/practice" className="text-gold hover:underline">My practice</Link> page, start your own practice
              account. It is separate from Kairos&apos;s.
            </>,
            "On any coin's report, press \"Trade it myself\". Kairos's suggested stop loss and targets are filled in for you, whatever it said. Change them if you like; \"Use Kairos's plan\" puts them back.",
            "Pick how much pretend money to put in. The page shows how much you would lose if the stop loss is hit. Most traders keep that to 1% or 2% of their money.",
            "You buy at the price of the moment you press the button. Every hour Kairos checks your stop loss and targets, with the same rules and fees as its own trades.",
            "Your trades have no time limit. Press \"Sell now\" whenever you want out.",
            "The My practice page shows you vs Kairos, and whether following Kairos helped you. After 30 finished trades each, you can start to see who does better.",
          ]}
        />
      </Panel>

      <Panel title="Before using real money">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed marker:text-muted-foreground">
          <li>
            Right now the banner says <strong>Not proven yet</strong>: in tests on past prices, just holding the coins made more
            money than following the calls.
          </li>
          <li>Practice for at least a month and wait for 30 or more finished practice trades.</li>
          <li>Never put in money you can&apos;t afford to lose. Kairos is an analysis tool, not financial advice.</li>
        </ul>
      </Panel>

      <Panel title="Words you'll see">
        <dl className="flex flex-col divide-y divide-border text-sm">
          {Object.entries(GLOSSARY).map(([key, t]) => (
            <div key={key} className="grid gap-1 py-3 sm:grid-cols-[180px_1fr] sm:gap-4">
              <dt className="font-medium">{t.word}</dt>
              <dd className="leading-relaxed text-muted-foreground">{t.text}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}
