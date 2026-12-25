<p align="center">
  <img src="docs/banner.png" alt="Kairos Terminal: the right moment, or no trade." width="100%">
</p>

<p align="center">
  <b>A personal crypto analyst that knows when not to trade.</b><br>
  PUMP, DUMP or SKIP calls with entry, stop loss and five targets, explained in plain English,<br>
  and tested honestly with pretend money before anyone trusts them.
</p>

<p align="center">
  <a href="https://github.com/Wilian1717/Kairos-Terminal/actions/workflows/ci.yml"><img alt="Tests" src="https://github.com/Wilian1717/Kairos-Terminal/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <a href="#status"><img alt="Status: early development" src="https://img.shields.io/badge/status-early%20development-orange"></a>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61DAFB">
  <img alt="Python 3.12" src="https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white">
  <img alt="LightGBM" src="https://img.shields.io/badge/model-LightGBM-2E7D32">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-RLS%20on%20every%20table-3ECF8E?logo=supabase&logoColor=white">
  <img alt="Vercel" src="https://img.shields.io/badge/Vercel-hosted-000000?logo=vercel&logoColor=white">
  <img alt="Cost" src="https://img.shields.io/badge/cost%20to%20run-Rp%200-C8A24A">
  <img alt="Real money" src="https://img.shields.io/badge/real%20money-never%20touched-C8A24A">
</p>

<p align="center">
  <a href="#what-it-does">What it does</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#honest-results">Honest results</a> ·
  <a href="#rules-it-never-breaks">Rules</a> ·
  <a href="#security">Security</a> ·
  <a href="#getting-started">Getting started</a>
</p>

---

*Kairos* (καιρός) is the ancient Greek word for the right moment: not just any time, but the opportune one. Kairos
Terminal waits for that moment. Most of the time its honest answer is **SKIP**, and it says so.

It is a private, single-user dashboard. A Python worker reads the market every few hours, a trained model scores the
chance of a big move, code turns that into a plan with a stop loss and targets, and an AI explains the plan in words a
beginner understands. Kairos then trades its own calls with pretend money, so every claim it makes is checked against
what really happened.

> [!WARNING]
> **Early development.** Kairos is still young. Features, numbers and even the model can change from week to week,
> and its live practice record is only just starting. Treat everything it shows as an experiment, not as a proven
> trading tool.

> [!IMPORTANT]
> Kairos never touches real money. There are no exchange keys, no order placement and no withdrawals anywhere in this
> code. It is an analysis and practice tool, not financial advice.

## What it does

| Feature | What you get |
|---|---|
| **Calls with a full plan** | Every 4 hours it checks your favorite coins and answers PUMP (likely up), DUMP (likely down, a warning only) or SKIP (not clear, so wait). A PUMP comes with an entry, a stop loss under a real floor in the chart, five targets, and a size that risks 1% of the account. |
| **Plain-English explanations** | Gemini writes what the chart and the news mean, using only numbers the code gives it. A guard removes any sentence with a number that wasn't in the input. |
| **Practice trading, two ways** | Kairos trades its own PUMP calls with pretend money. Next to it you trade by hand: buy now or set a buy price, keep or edit Kairos's targets, sell any time, and compare you against Kairos. |
| **Live trade screen** | A live chart with Kairos's levels, the price ticking like an exchange app, each trade's buys and sells step by step in money, and Kairos's newest check with an Analyze button. |
| **An overview dashboard** | Four boxes for both accounts, "Needs your attention" (close to a stop, a target reached, bad news), live open trades, favorites, and a timeline with a "Since your last visit" summary. |
| **Every coin, live** | A Coins page with every coin Binance sells for USDT: live prices, search, sorting, Kairos's latest call and a star to add favorites. |
| **News that protects** | The *news brake* turns a PUMP into SKIP when big bad news (a hack, a ban, a delisting) hits a coin. The hourly *news watch* reads new headlines about coins in open trades and warns you between checks. Neither ever sells for you. |
| **Hot coins** | Every hour: big coins that are in the news *and* trading far more than usual, with a 24-hour scoreboard of how the picks really did. |
| **Honest scoring** | A live report card grades every regular check 16 hours later. Walk-forward backtests, a weekly retrain, and a "not proven yet" banner that stays up until the numbers earn its removal. |
| **Built for beginners** | Simple words throughout, "?" hints on every number, a Guide page, USD or IDR (Bank Indonesia rate) and times in WIB. |

## How it works

```mermaid
flowchart LR
    T["⏱ Supabase timer<br/>starts each job on time"] --> W
    M["📈 Binance prices<br/>📰 crypto news"] --> W
    W["🐍 Python worker<br/>GitHub Actions"] <-->|numbers in, words out| AI["✍️ Gemini<br/>explains in plain English"]
    W --> DB[("🗄 Supabase database<br/>locked to one owner")]
    DB -->|live updates| S["🖥 Website on Vercel<br/>private login"]
    S -->|Analyze button| W

    classDef gold fill:#16161a,stroke:#c8a24a,color:#ece8de,stroke-width:1.5px
    class T,M,W,AI,DB,S gold
```

| Job | When (WIB) | What it does |
|---|---|---|
| **analyze** | 07:07, 11:07, 15:07, 19:07, 23:07, 03:07, or when you press Analyze | Reads the closed 4-hour candles and the news, scores the chance of a big move, builds the plan, asks the AI to explain it, and opens Kairos's practice trade on a PUMP. |
| **paper** | Every hour at :17 | Replays every open trade on the newest candles (targets, stops, the 72-hour limit), fills your buy-at-a-price orders on 1-minute candles, grades past checks, builds the hot coins list and runs the news watch. |
| **retrain** | Mondays 09:23 | Re-learns from the newest prices, runs the full walk-forward exam again, and saves the new model as a new version with its results. |
| **backtest** | When you press Backtest | Runs the full walk-forward exam and saves the results for the Tests page. |

GitHub's own schedule often runs late or skips runs, so a `pg_cron` timer in Supabase starts each workflow on time.
GitHub's schedule stays on as a backup, and the worker skips any run the timer already did.

**Code does the math, AI does the talking.** The model, the levels, the sizes and every result come from code. The AI
only puts those numbers into words, and it never decides a call.

## Honest results

Out-of-sample walk-forward backtest, August 2022 to December 2026 (52 test months), BTC, ETH, SOL, BNB and XRP, with a
0.1% fee and 0.05% slippage on every fill:

| Setup | Trades | Win rate | Avg result | Profit | Biggest drop |
|---|---:|---:|---:|---:|---:|
| **4h candles, sigmoid calibration (in use)** | 17 | 47% | −0.09R | −1.3% | 6.6% |
| 4h candles, isotonic calibration | 82 | 52% | −0.16R | −12.0% | 13.6% |
| 1h candles, isotonic calibration | 37 | 19% | −0.86R | −17.6% | 17.6% |
| 4h model, a call every hour | 78 | 47% | −0.20R | −12.6% | 17.8% |
| Buy and hold, same coins | | | | +92.4% | 65.7% |

*R* is the amount a trade risks: −0.09R means losing, on average, 9% of what hitting the stop loss would cost.

**Verdict: no proven edge yet.** Kairos loses far less than the other setups, but holding the coins made more money.
The site shows a "not proven yet" banner until a backtest has 30+ trades, an average result above zero, and beats buy
and hold after fees.

<details>
<summary><b>More information, tested fairly (December 2026)</b></summary>

<br>

`python -m kairos.feature_trial` runs the same exam with the normal information and with one new idea added, under a
rule fixed before the first run. An idea must lower the log loss overall, in both halves and in 60% of the test
months, without worse ranking (AUC) or clearly worse trades. A random-numbers control runs too and must fail.

| Information added | Log loss (lower is better) | Better months | AUC up | Passed? |
|---|---:|---:|---:|:---:|
| none (in use) | 0.9516 | | 0.620 | |
| buyers vs sellers (taker buy share, 4h and 24h) | 0.9519 | 44% | 0.619 | no |
| whole-market mood (20 big coins) | 0.9530 | 44% | 0.619 | no |
| Fear & Greed index | 0.9536 | 56% | 0.610 | no |
| random numbers (control) | 0.9520 | 44% | 0.620 | no |

None of the ideas helped, and two did worse than random numbers, so none is used. Kairos's own Bitcoin-mood features
already carry most of this information.

</details>

## Rules it never breaks

- **No real money, ever.** No exchange keys, no orders, no withdrawals.
- **Spot only.** No leverage, no shorting. DUMP is a warning, never a trade.
- **A stop loss on every trade.** After target 1 is reached, the stop moves up to the buy price.
- **Risk 1% per trade.** After 3 losses in a row, Kairos pauses for 48 hours.
- **Big coins only.** A coin needs at least $50M traded in 24 hours for a call. Smaller coins jump around too much to judge.
- **SKIP is a valid answer.** Kairos only buys when its chance of going up is at least 55% and clearly above the chance of going down.
- **Calls are saved before results.** Every check is stored when it's made and graded afterwards, so nothing is picked with hindsight.
- **No conclusions before 30 trades.** Fewer results could just be luck, and the pages say so.
- **Every threshold lives in one file** ([`worker/kairos/config.py`](worker/kairos/config.py)), each with a short reason.

## Security

- **Private by design.** One account, sign-ups switched off, and every page and API route checks the login on the server.
- **Row Level Security on every table.** The browser key can only read the owner's own rows. Logged-out visitors get nothing.
- **Secrets stay server-side.** The database service key lives only in GitHub Secrets. The website gets the public browser key alone.
- **Strict browser protection.** A per-request nonce Content-Security-Policy, HSTS, frame blocking and a locked-down Permissions-Policy.
- **Quiet public logs.** The repository is public, so the worker's Actions logs never print prices, calls, balances or results. Details go to a private table.
- **Checked.** A December 2026 audit against [Aegis](https://github.com/Wilian1717/AEGIS) Level 2 found no high or medium issues.
- **Watched.** GitHub secret scanning with push protection, Dependabot security alerts, and tests on every push.

Found a security problem? Please report it privately, as described in [SECURITY.md](SECURITY.md).

## Tech stack

| Part | Built with |
|---|---|
| Website | Next.js 16 (App Router), React 19, Tailwind CSS 4, TradingView Lightweight Charts |
| Worker | Python 3.12, LightGBM, pandas, scikit-learn, pydantic, feedparser |
| Database and login | Supabase (Postgres, Row Level Security, Realtime, pg_cron, Vault) |
| AI | Google Gemini, free tier, with strict JSON output |
| Market data | Binance public API (no key) |
| News | Google News and the RSS feeds of CoinDesk, Cointelegraph, Decrypt, The Block and CryptoNews |
| Hosting | Vercel (website) and GitHub Actions (worker), both on free plans |

## Project structure

```
Kairos-Terminal/
├── web/                 Next.js website
│   ├── src/app/         pages: dashboard, coins, trades, practice, guide, settings
│   ├── src/components/  charts, trade cards, dashboard, report card
│   └── src/lib/         data access, trade math, formatting, Kairos's plan rules
├── worker/              Python worker
│   ├── kairos/          analyze, paper, retrain, backtest, news, AI, safety
│   └── tests/           pytest suite
├── supabase/migrations/ database schema, RLS policies, timer
├── .github/workflows/   analyze, paper, retrain, backtest, diagnostics
└── KAIROS_SPEC.md       the full plan
```

## Getting started

Everything runs on free plans. You need accounts on GitHub, Supabase, Vercel and Google AI Studio (for a Gemini key).

<details>
<summary><b>1. Run the worker locally</b></summary>

<br>

```bash
cd worker
python -m venv .venv
.venv/Scripts/activate        # Windows. On Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
pytest -q
python -m kairos diagnostics
python -m kairos backtest --interval 4h             # prints the report, saves nothing
python -m kairos backtest --interval 4h --rolling   # same model, a call every hour
python -m kairos analyze --symbol SOLUSDT           # writes a report to Supabase
```

Copy `.env.example` to `.env` in the repo root and fill in what you have. Missing secrets show as SKIP, not FAIL.

</details>

<details>
<summary><b>2. Run the website locally</b></summary>

<br>

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

It needs `web/.env.local` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable key), and
for the buttons `GITHUB_DISPATCH_TOKEN` and `GITHUB_REPO`. Never put the service role key here.

</details>

<details>
<summary><b>3. GitHub secrets</b></summary>

<br>

1. Settings > Secrets and variables > Actions > New repository secret:
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_USER_ID`, `GEMINI_API_KEY`.
2. Actions > diagnostics > Run workflow. Binance OK means good to go.

</details>

<details>
<summary><b>4. Deploy the website on Vercel</b></summary>

<br>

1. Sign in to vercel.com with GitHub. Add New > Project > import `Kairos-Terminal`.
2. Root Directory: `web`. Framework: Next.js (found automatically).
3. Environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`: your Supabase project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the publishable key (`sb_publishable_...`)
   - `GITHUB_REPO`: `your-name/Kairos-Terminal`
   - `GITHUB_DISPATCH_TOKEN`: the token from the next step
4. Deploy. `web/vercel.json` runs the server in Singapore, next to Supabase.

</details>

<details>
<summary><b>5. The token for the Analyze and Backtest buttons</b></summary>

<br>

GitHub > Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token:

- Repository access: Only select repositories > `Kairos-Terminal`
- Permissions > Repository > Actions: Read and write. Nothing else.
- Expiration: up to a year. Put a reminder in your calendar to renew it.

Paste it only into Vercel (and `web/.env.local` if you test the buttons locally). It can start workflows in this one
repository and nothing more.

</details>

<details>
<summary><b>6. The token for the Supabase timer</b></summary>

<br>

Make a second fine-grained token the same way (name it `kairos-supabase-timer`, only `Kairos-Terminal`, Actions: Read
and write). Then in Supabase: Integrations > Vault > Add new secret, name `github_dispatch_token`, value the token.
Never put it in a file or a chat. Check it works in the SQL editor:

```sql
select private.start_workflow('paper.yml');   -- null = no token yet; a number = request sent
-- a few seconds later; 204 means GitHub started the run:
select status_code, error_msg from net._http_response order by created desc limit 1;
```

</details>

<details>
<summary><b>7. Supabase settings to check</b></summary>

<br>

- Authentication > Sign In / Providers: turn off "Allow new users to sign up". Your single account already exists.
- Leaked password protection is a Pro plan feature, so it stays off on the free plan. A long, unique password does the
  same job for one account.

</details>

## Status

**Early development.** The core is built and running every day, but Kairos is still proving itself.

All planned milestones are built and running: data and model, the report engine, news and AI, the database and
worker, the website, the buttons, practice trading, and the weekly retrain. On top of the plan: trading by hand next
to Kairos, buy-at-a-price orders, the news brake and news watch, hot coins, the live report card, the overview
dashboard and the Coins page.

**What "early" means here:**

- The backtest shows **no proven edge yet** (see [Honest results](#honest-results)).
- The live practice record is just starting. Kairos waits for clear chances, so its first trades can take weeks.
- Expect changes: features, pages and rules are still being added and tuned.

**Next:** keep practice trading for at least a month and 30+ closed trades before trusting anything here with real
money.

## Contributing

Ideas, bug reports and small fixes are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first: it lists the
rules every change must keep, like never touching real money and staying free to run.
Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## License

Released under the [MIT License](LICENSE). You may use, copy, change and share the code, as long as the license
notice stays with it. The software comes with no warranty, and nothing it shows is financial advice.

## Credits

Coin icons: [web3icons](https://github.com/0xa3k5/web3icons) (MIT license). They are copied into `web/public/coins`
at build time by `web/scripts/copy-coin-icons.mjs`, which keeps only plain drawings, and are served with a strict
Content-Security-Policy.

---

<p align="center"><sub>Kairos is an analysis tool, not financial advice.</sub></p>
