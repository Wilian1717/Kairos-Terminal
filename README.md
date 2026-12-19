# Kairos Terminal

> The right moment, or no trade.

A personal crypto analyst dashboard. It makes PUMP / DUMP / SKIP calls, draws
entry, stop and take-profit levels, explains them in plain English, and
paper-trades its own calls with fake money. You can also paper-trade by hand
next to it ("Trade it myself") and compare you vs Kairos. It never touches real
money: there are no exchange keys, no orders and no withdrawals anywhere in the code.

Full plan: [KAIROS_SPEC.md](KAIROS_SPEC.md).

## Status

| Milestone | State |
|---|---|
| 0. Repo, diagnostics | done (all sources OK from GitHub) |
| 1. Data, model, walk-forward backtest | done |
| 2. Report engine (levels, stop, TPs, size, safety) | done, unit tested |
| 3. News + AI explanation (Gemini free tier) | done, with fallback |
| 4. Supabase schema + RLS, worker jobs on GitHub Actions | done |
| 5. Website: login, dashboard, live chart, report card, USD/IDR | done |
| 6. Analyze and Backtest buttons | done (needs the dispatch token, see below) |
| 7. Paper accounts, performance page, trade "why" | done |
| 8. Weekly retrain, model versions, edge banner | done |
| Extra: trade it myself (manual practice account, Sell now, you vs Kairos) | done |
| Extra: separate "Kairos trades" and "My practice" pages, trade timelines in money, favorites (star), coin icons, plain-word reports | done |

Next: paper trade for at least a month and 30+ closed trades before trusting
anything here with real money.

## Honest numbers so far

Out-of-sample walk-forward backtest, Aug 2022 to Dec 2026, BTC ETH SOL BNB XRP,
0.1% fee and 0.05% slippage per fill:

| Setup | Trades | Win rate | Avg result | Profit | Biggest drop |
|---|---|---|---|---|---|
| 4h candles, sigmoid calibration (in use) | 17 | 47% | -0.09R | -1.3% | 6.6% |
| 4h candles, isotonic calibration | 82 | 52% | -0.16R | -12.0% | 13.6% |
| 1h candles, isotonic calibration | 37 | 19% | -0.86R | -17.6% | 17.6% |
| Buy and hold, same coins | | | | +92.4% | 65.7% |

Verdict: **no proven edge yet**. The site shows this banner until a backtest
has 30+ trades, an average result above 0 and beats buy and hold after fees.
Most of the time the right call is SKIP, and the site says so.

## How it works

```
GitHub Actions (Python worker, free)        Supabase (free)           Vercel (free)
  analyze  every 4h + Analyze button  --->  reports, news       <---  Next.js website
  paper    every hour                 --->  paper trades               (login, chart,
  retrain  every Monday               --->  model versions             report card,
  backtest Backtest button            --->  backtest runs              performance)
```

Code does the math (model, levels, sizes, results). The AI only writes the
words, from numbers the code gives it, and a guard drops any sentence with a
number that wasn't in the input.

## Run the worker locally

```bash
cd worker
python -m venv .venv
.venv/Scripts/activate        # Windows. On Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
pytest -q
python -m kairos diagnostics
python -m kairos backtest --interval 4h      # prints the report, saves nothing
python -m kairos analyze --symbol SOLUSDT    # writes a report to Supabase
```

Copy `.env.example` to `.env` (in the repo root) and fill in what you have.
Missing secrets show as SKIP, not FAIL.

## Run the website locally

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

It needs `web/.env.local` with `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable key), and for the buttons
`GITHUB_DISPATCH_TOKEN` and `GITHUB_REPO`. Never put the service role key here.

## GitHub setup

1. Settings > Secrets and variables > Actions > New repository secret:
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_USER_ID`, `GEMINI_API_KEY`.
2. Actions > diagnostics > Run workflow. Binance OK means good to go.

## Website setup (Vercel, free Hobby plan)

1. Sign in to vercel.com with GitHub. Add New > Project > import `kairos-terminal`.
2. Root Directory: `web`. Framework: Next.js (found automatically).
3. Environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`: your Supabase project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the publishable key (`sb_publishable_...`)
   - `GITHUB_REPO`: `your-name/kairos-terminal`
   - `GITHUB_DISPATCH_TOKEN`: the token from the next section
4. Deploy. `web/vercel.json` runs the server in Singapore, next to Supabase.

## The token for the Analyze and Backtest buttons

GitHub > Settings > Developer settings > Personal access tokens > Fine-grained
tokens > Generate new token:

- Repository access: Only select repositories > `kairos-terminal`
- Permissions > Repository > Actions: Read and write. Nothing else.
- Expiration: up to a year. Put a reminder in your calendar to renew it.

Paste it only into Vercel (and `web/.env.local` if you test the buttons
locally). It can start workflows in this one repo and nothing more.

## Supabase settings to check

- Authentication > Sign In / Providers: turn off "Allow new users to sign up".
  Your single account already exists.
- Leaked password protection is a Pro plan feature, so it stays off on the
  free plan. A long, unique password does the same job for one account.

---

Kairos is an analysis tool, not financial advice.

## Credits

Coin icons: [web3icons](https://github.com/0xa3k5/web3icons) (MIT license). They are copied into
`web/public/coins` at build time by `web/scripts/copy-coin-icons.mjs`, which keeps only plain
drawings, and are served from this site with a strict Content-Security-Policy.
