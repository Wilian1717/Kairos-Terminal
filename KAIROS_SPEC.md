# Kairos Terminal: Build Spec

> "The right moment, or no trade."

- Version: 1.0 (2026-12-15)
- Owner: Wilian
- Status: plan agreed, ready to build in milestones

## Changes since v1.0

- 2026-12-15: GitHub Models was retired on 2026-07-30. AI text now uses the Gemini API free tier (`GEMINI_API_KEY` secret, OpenAI-compatible endpoint). `permissions: models: read` is no longer needed.
- 2026-12-15: CryptoPanic API has no free plan anymore. It is optional (skipped without a token). News comes from Google News RSS plus CoinDesk, Cointelegraph, Decrypt, The Block and Cryptonews RSS.
- 2026-12-15: `FEE_RATE` set to 0.1% per side (Binance and Bitget spot fee).

---

## 0. How to use this file (for Claude Code)

- Build one milestone at a time (section 15). After each milestone, stop, show what works, and wait for approval.
- Stop after Milestone 1 and show the backtest results before building the website.
- Everything must stay free. Ask before adding any service that costs money or needs a credit card.
- Never add exchange API keys, order placement, withdrawals, or anything that moves real money.
- Golden rule: **code does the math, AI does the talking.**
- Keep code simple and readable. The owner is learning Python, so add short comments that explain why.
- All thresholds and defaults live in one config file, not scattered in code.
- UI text: simple English, sentence case, no em dashes.

---

## 1. What Kairos is

Kairos Terminal is a personal crypto analyst dashboard (website). For a coin it shows:

- A call: **PUMP** (likely up), **DUMP** (likely down) or **SKIP** (not sure), with a confidence %.
- Entry, stop loss and TP1 to TP5, each TP with its historical hit rate.
- A plain-English explanation of the chart and of the latest news for that coin.
- A live chart with all of those levels drawn on it.

It also paper-trades its own calls with fake money and keeps an honest performance report that explains why trades won or lost.

Kairos is an analyst, not a trading bot. The owner places real trades manually on a licensed Indonesian exchange. Kairos never touches real money.

Name: Kairos is the Greek god of the right moment. Inside the app it is shown as "Kairos".

---

## 2. Hard rules

| Rule | Detail |
|---|---|
| Free only | Rp 0 running cost. No paid APIs, no credit card |
| No real trading | No exchange keys, no orders, no withdrawals |
| Spot only | Long trades only. DUMP calls are warnings, not short trades |
| Code does the math | Python computes every number. The AI only explains the data it is given |
| SKIP is valid | If the model is not confident, the call is SKIP |
| Stop loss always | Every PUMP call has a stop loss |
| Risk 1% | Default risk per trade is 1% of the account (configurable) |
| Big coins only | Liquid coins only. Low-volume coins get no signal |
| Honest numbers | Calls are saved before results are known. No conclusions before 30 closed trades |
| Private | The whole website is behind login (single user) |
| Not financial advice | Shown in the footer |

---

## 3. Architecture

```
GitHub Actions (public repo): Python worker "kairos"
  - every 4h: analyze the watchlist
  - hourly: paper-trade check + performance snapshot
  - weekly: retrain the model
  - on demand: analyze one coin / run a backtest
  - daily: keepalive commit
      |
      |  candles: Binance data-api + data.binance.vision
      |  news:    CryptoPanic, Google News RSS, crypto site RSS
      |  AI text: GitHub Models (GITHUB_TOKEN with models: read)
      |  FX:      Frankfurter (USD to IDR, Bank Indonesia rate)
      v
Supabase (free): Postgres + Auth + Realtime + Storage (model files)
      ^
      |  server components read data, Realtime pushes updates
      |
Next.js on Vercel (free Hobby)
  - "Analyze" / "Backtest" buttons -> API route -> GitHub workflow_dispatch
      |
      v
Browser: live candles from the Binance websocket (data-stream.binance.vision)
```

Flows:

1. **Scheduled analysis (every 4h):** analyze the watchlist, save reports, the website updates through Realtime.
2. **On-demand analysis:** user clicks Analyze. The API route checks login and rate limit, inserts an `analysis_requests` row, and calls GitHub `workflow_dispatch`. The worker runs (about 1 to 2 min), saves the report and updates the request status. The website shows it through Realtime.
3. **Paper check (hourly):** update open paper trades (TP, stop, time stop), score DUMP warnings, save a performance snapshot and a heartbeat.
4. **Weekly retrain:** download history, train, walk-forward evaluate, upload the model to Supabase Storage, register the version.
5. **Keepalive (daily):** small commit to the repo, because scheduled workflows in public repos switch off after 60 days without repo activity.

---

## 4. Tech stack

### Frontend
- Next.js (App Router, latest stable) + TypeScript (strict)
- Tailwind CSS v4 + shadcn/ui + lucide-react icons
- lightweight-charts v5 (TradingView, Apache-2.0): candles, price lines, markers, RSI pane. Keep the attribution the license asks for
- Live prices: Binance public websocket from the browser. Fallback: TradingView Advanced Chart widget (free, real-time crypto, but it can't show our levels)
- Fonts: Geist Sans + Geist Mono through next/font
- Supabase: `@supabase/ssr` for auth in the App Router, `supabase-js` for Realtime

### Worker
- Python 3.12: pandas, numpy, lightgbm, scikit-learn (calibration), pydantic (validation), httpx, feedparser (RSS), supabase-py
- Tests: pytest
- Runs on GitHub Actions (ubuntu-latest) in a public repo

### Services (all free)
- Supabase free plan: Postgres, Auth, Realtime, Storage
- Vercel Hobby: hosting + API routes
- GitHub Actions + GitHub Models

### Repo layout
```
kairos-terminal/
  KAIROS_SPEC.md
  README.md
  .env.example
  .github/workflows/      diagnostics, analyze, paper, backtest, retrain, keepalive
  worker/
    requirements.txt
    kairos/
      __main__.py         CLI: diagnostics | backtest | analyze | paper | retrain
      config.py           every threshold and default in one place
      data/               market data providers, history download, fx
      features.py
      labels.py
      levels.py           ATR, swing points, support/resistance
      model.py            train, calibrate, predict
      backtest.py
      report.py           call, entry, stop, TPs, position size
      safety.py
      news/               cryptopanic, rss, dedupe
      ai.py               GitHub Models client, prompt, validation, number guard
      paper.py
      performance.py      metrics, patterns, cause tags
      db.py               Supabase access
    tests/
  web/                    Next.js app
  supabase/migrations/    SQL schema, RLS, Realtime
```

---

## 5. Data sources (all free)

| Data | Source | Notes |
|---|---|---|
| Recent candles | `https://data-api.binance.vision/api/v3/klines?symbol=SOLUSDT&interval=1h&limit=1000` | Binance market-data-only domain, no key. Known workaround for HTTP 451 on US servers (GitHub runners) |
| 24h volume | `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=SOLUSDT` | For the big-coins filter |
| History | `https://data.binance.vision/data/spot/monthly/klines/SOLUSDT/1h/SOLUSDT-1h-2024-01.zip` | Monthly zip files. Spot files from 2025 onward use microsecond timestamps, older ones use milliseconds: normalize both |
| Live candles (browser) | `wss://data-stream.binance.vision/ws/solusdt@kline_1h` | Runs on the viewer's own connection |
| News (aggregator) | CryptoPanic API, free plan | Use the endpoint shown in the CryptoPanic developer dashboard. Filter by coin (`currencies=SOL`). Token in secrets |
| News (per coin) | `https://news.google.com/rss/search?q=solana+crypto+when:1d&hl=en-US&gl=US&ceid=US:en` | Free, no key. Links are Google redirect links |
| News (market) | RSS feeds: CoinDesk, Cointelegraph, Decrypt | Filter by coin name and ticker |
| USD to IDR | `https://api.frankfurter.dev/v2/rate/USD/IDR?providers=BI` | Bank Indonesia rate, free, no key. Fetch once a day |
| AI text | `https://models.github.ai/inference/chat/completions` | GitHub Models, free with rate limits. In Actions: `permissions: models: read` and use `GITHUB_TOKEN`. Use a low-tier model (for example `openai/gpt-4o-mini` or the current equivalent in the catalog). Backup: Gemini API free tier |

Rules:
- Put market data behind one interface (`MarketData` provider), so switching to another exchange is a config change (ccxt can power the fallback).
- Follow each source's terms (attribution where required).
- Don't fetch the same source twice in one run.
- Retry with backoff. If a source fails, record it in `runs` and continue with what is available.

---

## 6. Analysis engine

### 6.1 Candles and coins
- Base timeframe: 1h candles. Use only **closed** candles for features and calls, never the candle still forming.
- Default watchlist: BTCUSDT, ETHUSDT, SOLUSDT, BNBUSDT, XRPUSDT (editable in settings).
- Big-coins filter: 24h quote volume of at least $50M. Below that: no call, show "Low liquidity: no signal".

### 6.2 Features (only data at or before candle t)
- Returns over 1h, 4h, 12h, 24h, 72h
- RSI(14), ATR(14) as % of price, Bollinger band width (20, 2)
- Distance from EMA 20 / 50 / 200 in ATR units, EMA 50 slope
- Volume z-score vs the last 24h and 72h
- BTC context for other coins: BTC 4h and 24h returns, BTC distance from its EMA 200
- Distance to the nearest support and resistance in ATR units
- Hour of day and day of week (UTC)

### 6.3 Labels (triple barrier)
- R = 1.5 x ATR(14) at candle t
- Up: price hits entry + 1R before entry - 1R within the horizon. Down: the opposite. None: neither
- Horizon default: 4 hours (`HORIZON_HOURS` in config). Tune only with walk-forward validation
- Use candle highs and lows. If one candle touches both barriers, count it as Down (conservative)

### 6.4 Model
- LightGBM multiclass (up / down / none), one model pooled across the watchlist coins, coin as a categorical feature
- Calibrate the probabilities (isotonic or sigmoid) on out-of-sample folds, so "70%" really means about 70%
- Save the feature list, params, metrics and version with every model

### 6.5 Call logic (defaults in config)
- PUMP if p_up >= 0.55 and p_up - p_down >= 0.15
- DUMP if p_down >= 0.55 and p_down - p_up >= 0.15
- Otherwise SKIP
- Confidence shown = calibrated probability of the called side
- While the safety pause is active: still save the report, but show a "Cooling down" banner and open no paper trades

### 6.6 Levels, stop loss and TPs (PUMP calls)
- Swing points: 5-bar fractals (a high above the 2 candles on each side, same for lows) on the last 300 candles
- Support/resistance: cluster swing prices within 0.5 x ATR and keep clusters touched at least 2 times. Show the 2 nearest on each side
- Entry: last close
- Stop loss: just below the nearest swing low under the entry, minus 0.2 x ATR. If that is closer than 1 x ATR or further than 3 x ATR from the entry, use entry - 1.5 x ATR instead
- R = entry - stop loss
- TP1 = entry + 1R, TP2 = +1.5R, TP3 = +2R, TP4 = +3R, TP5 = +4R
- Snap: if a resistance lies within 0.3 x ATR below a TP, move that TP to just under the resistance (minus 0.05 x ATR). Keep TPs above the entry and strictly increasing
- Hit rate per TP: from the backtest, the share of past PUMP calls in the same confidence bucket where price reached that TP before the stop (within the 72h paper time stop)
- Unit test example: entry 100, stop 96.5 gives TP1 103.5, TP2 105.25, TP3 107, TP4 110.5, TP5 114

### 6.7 DUMP calls
- Spot only, so no trade. Save it as a warning: "Avoid buying, or consider selling what you hold"
- Scoring: success if price falls at least 1R (R = 1.5 x ATR) before rising 1R, within the horizon

### 6.8 Position size (shown on every PUMP call)
- risk_amount = account_balance x risk_pct
- position_value = risk_amount / ((entry - stop) / entry)
- Example: Rp 10,000,000 x 1% = Rp 100,000. A stop 3.5% below the entry gives a position of Rp 2,857,143
- Shown in USD or IDR (setting), with "plus fees"

### 6.9 Safety checks
- Loss limit: after 3 losing paper trades in a row, pause new calls for 48 hours (both configurable)
- Spot only, no leverage, no futures
- Big-coins filter (6.1)
- Stop loss on every PUMP call
- Max one open paper trade per coin

---

## 7. Backtest

- Walk-forward: train on the last 18 months, test on the next 1 month, roll forward monthly. Report out-of-sample results only
- Never shuffle time series. Add a unit test that fails if any feature uses future data
- Costs: fee 0.2% per side (`FEE_RATE`), slippage 0.05% per fill (`SLIPPAGE`)
- Trade rules: exactly the same as paper trading (section 8)
- Output (JSON + short markdown summary):
  - win rate, number of trades, average win and average loss (R), expectancy (R), profit factor
  - max drawdown, longest losing streak
  - TP1 to TP5 hit rates, DUMP warning accuracy
  - calibration table (confidence bucket vs actual win rate)
  - comparison with buy and hold of the same coins over the same period
- If expectancy after costs is not above 0, or it doesn't beat buy and hold: mark the model "No proven edge yet". The website shows this as a banner

---

## 8. Paper trading engine

- Paper accounts: name, start balance (stored in USD), risk %, start date, status. More than one is allowed (for example 1% vs 2% risk)
- A paper trade opens on every PUMP call (unless paused or the coin already has an open trade), sized with 6.8
- Each trade is created when the call is made, before the result is known
- Hourly check with the latest closed 1h candles:
  - Partial exits: sell 30% at TP1, 25% at TP2, 20% at TP3, 15% at TP4, 10% at TP5
  - After TP1: move the stop to the entry (break-even)
  - Stop hit: close the rest
  - Time stop: close the rest after 72 hours
  - One candle touches both the stop and a TP: assume the stop came first (conservative)
  - Apply fees and slippage on every fill
- Save each trade with its fills, R multiple, P&L % and exit reason
- Track results in % (equity multiplier), so any starting amount can be displayed instantly

---

## 9. News and AI explanation

### 9.1 News pipeline
- For each analysis, fetch: CryptoPanic (last 24h, this coin), Google News RSS (coin name + "crypto", last day), market RSS filtered by coin
- Dedupe: normalize titles and drop near-duplicates (Jaccard similarity of 0.8 or more on word sets)
- Keep the 10 most recent and relevant. Store source, url, title, published_at, fetched_at

### 9.2 AI call (one per report)
- Input: the computed numbers (call, confidence, entry, stop, TPs, levels, indicators), simple tags (trend, BTC mood, volume) and the headlines with their times
- System prompt essentials:
  - Explain in simple English for a beginner
  - Use only the data provided
  - Never invent prices or levels, never promise profit
  - Max 3 sentences per text field, no em dashes
- Output: strict JSON, validated with pydantic:

```json
{
  "chart_explanation": "string",
  "news_summary": "string",
  "news": [
    {"id": "string", "sentiment": -1.0, "importance": 1, "type": "listing|hack|regulation|partnership|macro|other"}
  ],
  "risk_notes": ["string"]
}
```

- Number guard: every number in the AI text must exist in the input payload (formatting differences allowed). Drop any sentence that fails
- Fallback: if the AI fails or is rate limited, save the report without AI text (`ai_ok = false`). All numbers still show

---

## 10. Performance report

- **Scoreboard:** win rate, closed trades, profit after fees (% and USD/IDR), average win vs average loss (R), expectancy, longest losing streak, biggest drop, real TP1 to TP5 hit rates, DUMP warning accuracy, comparison with buy and hold
- **Patterns (computed by code):** results by coin, by BTC mood (up / down / sideways from BTC 24h return and EMA 200), by confidence bucket (calibration check), by setup type (support bounce / breakout / other), with or without big news, by time of day
- **Trade-by-trade "why":**
  - Snapshots: at entry (features, levels, BTC state, news seen, confidence), hourly while open (BTC move, new headlines with times, volume), and at exit
  - Cause tags (rules in code):
    - `btc_dump`: BTC fell 2% or more during the trade. `btc_pump`: BTC rose 2% or more
    - `bad_news` / `good_news`: a headline published after entry with sentiment <= -0.5 / >= 0.5 and importance >= 3
    - `against_trend`: PUMP while price was below EMA 200
    - `stop_too_tight`: stop distance under 1 x ATR at entry
    - `late_entry`: price had already moved more than 1.5 x ATR in the 4h before entry
    - `low_volume`: volume z-score at entry under -0.5
  - The AI writes 2 to 3 lines from the tags and headlines only, worded as "likely causes"
- **Monthly summary:** the AI lists the patterns and suggests rule changes. A change is applied only after the owner approves it and a new backtest confirms it
- Under 30 closed trades: show "Not enough data yet" instead of conclusions
- Computed after each hourly check and stored in `performance_snapshots`, so pages load fast

---

## 11. Database (Supabase)

Every table has `owner_id uuid` and Row Level Security: the owner can only read and write their own rows. The worker uses the service role (secret) key, stored only in GitHub Secrets. Public sign-ups are disabled; the owner account is created once by hand.

| Table | Key columns |
|---|---|
| settings | owner_id (pk), currency ('USD','IDR'), risk_pct, loss_limit_streak, pause_hours, watchlist text[], updated_at |
| reports | id, symbol, candle_time, created_at, call ('PUMP','DUMP','SKIP'), p_up, p_down, confidence, entry, stop_loss, tps jsonb [{n, price, hit_rate}], atr, levels jsonb, indicators jsonb, tags text[], chart_explanation, news_summary, risk_notes jsonb, ai_ok, model_version, horizon_hours, paused, low_liquidity |
| news_items | id, report_id, symbol, source, title, url, published_at, fetched_at, sentiment, importance, type |
| analysis_requests | id, kind ('analyze','backtest'), symbol, params jsonb, status ('queued','running','done','error'), error, result_id, created_at, finished_at |
| paper_accounts | id, name, start_balance_usd, risk_pct, start_at, status ('active','paused'), paused_until, equity_multiplier |
| paper_trades | id, account_id, report_id, symbol, opened_at, entry, stop, tps jsonb, size_pct, status ('open','closed'), fills jsonb, closed_at, exit_reason ('stop','breakeven','tp5','time'), r_multiple, pnl_pct |
| trade_snapshots | id, trade_id, kind ('entry','update','exit'), taken_at, data jsonb |
| dump_warnings | id, report_id, symbol, created_at, resolved_at, success |
| performance_snapshots | id, account_id, created_at, metrics jsonb, patterns jsonb |
| backtest_runs | id, params jsonb, created_at, metrics jsonb, equity_curve jsonb |
| model_versions | id, created_at, storage_path, metrics jsonb, active, edge_status ('proven','not_proven') |
| fx_rates | date (pk), usd_idr |
| runs | id, workflow, started_at, finished_at, status, details jsonb |

- Enable Realtime on: reports, analysis_requests, paper_trades, performance_snapshots
- Storage: private bucket `models` for model files
- Size: stay well under the free 500 MB. Don't store raw candles in the database
- The free plan pauses a project after a week without database activity: the hourly worker keeps it awake

---

## 12. GitHub Actions

Public repo. Secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_USER_ID`, `CRYPTOPANIC_TOKEN`. The built-in `GITHUB_TOKEN` is used for GitHub Models.

| Workflow | Trigger | Job |
|---|---|---|
| diagnostics.yml | manual | Check every source (Binance data-api, CryptoPanic, Google News RSS, Frankfurter, GitHub Models, Supabase) and print OK / FAIL |
| analyze.yml | cron `7 */4 * * *` + `workflow_dispatch` (inputs: symbol, request_id) | Analyze the watchlist or one coin, save reports, update the request status |
| paper.yml | cron `17 * * * *` | Update paper trades and DUMP warnings, save a performance snapshot and a heartbeat |
| backtest.yml | `workflow_dispatch` (inputs: params, request_id) | Run a backtest and save it to `backtest_runs` |
| retrain.yml | cron `23 2 * * 1` | Download history, train, walk-forward evaluate, upload the model, register the version |
| keepalive.yml | cron `37 0 * * *` | Commit a small heartbeat file so schedules don't switch off |

Notes:
- Cron runs in UTC. Avoid minute 0, because the start of each hour is a high-load time
- Scheduled runs can start late or be skipped. The website shows "Last run" from the `runs` table
- Use `concurrency` groups so runs of the same workflow never overlap
- `permissions`: `models: read` where AI is used, `contents: write` only for keepalive
- Cache pip packages and downloaded history with `actions/cache`

---

## 13. Website

### 13.1 Pages
- `/login`: Supabase Auth (email + password or magic link). No sign-up page
- `/` (dashboard): watchlist sidebar (coin, live price, 24h %, latest call badge). Selected coin: live chart + report card. Top bar: search (Cmd+K), Analyze button, USD/IDR toggle, paper balance chip, "Last run" status
- `/coin/[symbol]`: chart + report history
- `/performance`: scoreboard tiles, equity curve, patterns, trades list
- `/trades/[id]`: the trade's chart + the "why" explanation
- `/paper`: paper accounts, simulation amount, backtest button and results
- `/settings`: watchlist, risk %, loss limit, currency, start balance

### 13.2 Chart (lightweight-charts)
- 1h candles, last 7 days by default. Buttons: 15m, 1h, 4h, 1D
- Lines: entry (blue, solid), stop loss (red, solid), TP1 to TP5 (green, dashed, labels like "TP1 103.50 · 61%"), 1 to 2 nearest support/resistance levels (gray, dashed)
- Max 2 trend lines: EMA 20 and EMA 50
- Markers: past calls (up arrow for PUMP, down arrow for DUMP), colored by result
- Volume histogram, and RSI(14) in its own small pane with 30/70 lines
- Live: the websocket updates the last candle. Levels come from the latest report

### 13.3 Report card
- Call badge + confidence + time. Entry, stop, TP table with hit rates. Position size in the chosen currency
- Chart explanation, news summary, headline list with links and times
- Banners: "Cooling down" (pause), "No proven edge yet" (model status), "Low liquidity: no signal"
- Footer: "Kairos is an analysis tool, not financial advice."

### 13.4 Analyze and Backtest buttons
- `POST /api/analyze` and `POST /api/backtest` (route handlers):
  - Check the Supabase session on the server
  - Validate the symbol with `^[A-Z0-9]{2,15}USDT$`
  - Rate limit: max 10 requests per hour (count rows in `analysis_requests`)
  - Insert an `analysis_requests` row (queued), then call GitHub `workflow_dispatch` with a fine-grained token (Actions: read and write, this repo only), stored only on the server
- The UI listens through Realtime: queued, running, done (show the report) or error

### 13.5 Currency
- Money is stored in USD. IDR uses the latest `fx_rates` row (Bank Indonesia rate via Frankfurter). Show the rate date in a tooltip
- Small note in IDR mode: prices on local exchanges can differ a bit from Binance

### 13.6 Design: black, elegant, modern
- Colors: background `#0A0A0B`, surface `#111113`, raised surface `#17171A`, borders `rgba(255,255,255,0.08)`, text `#EDEDED`, muted text `#8A8A8F`
- One accent, used sparingly (logo, active nav, focus rings): muted gold `#C8A24A`
- Up `#26A69A`, down `#EF5350` (muted, no neon). Entry line `#4C8DF6`
- Fonts: Geist Sans for UI, Geist Mono with tabular numbers for prices
- Cards: 12px radius, 1px borders. No shadows, no glow, no gradients
- Generous spacing, big clean numbers
- Layout: sidebar on desktop, bottom tabs on phone. Chart first, report beside it (desktop) or below it (phone)
- Motion: 150 to 200 ms ease-out. Skeleton loaders instead of spinners
- Logo: "KAIROS TERMINAL" in Geist Mono with a small gold mark

### 13.7 Performance rules
- Server components by default. Only the chart, live price, toggles and Realtime listeners are client components
- Load the chart with `next/dynamic` (`ssr: false`) after the page shell
- No polling: websocket for prices, Realtime for reports and requests
- Pages read precomputed `performance_snapshots`. No heavy math in the browser
- No heavy animation or chart libraries
- Targets: Lighthouse mobile 90+, LCP under 2.5 s, first-load JS under about 170 KB gzipped on the dashboard

### 13.8 Security
- Every page requires login (middleware)
- RLS on every table. The service role key never goes to the browser or Vercel
- Server-only env vars: `GITHUB_DISPATCH_TOKEN`, `GITHUB_REPO`
- Public env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key)
- Security headers: Content-Security-Policy (allow self, the Supabase URL, `wss://data-stream.binance.vision`, and TradingView only if the widget is used), X-Frame-Options DENY, Referrer-Policy, Permissions-Policy
- `.env` files are git-ignored. Provide `.env.example`

---

## 14. Day 1 test (do this first)

1. Laptop browser: open `https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=5`. If you see numbers, it works
2. GitHub: run `diagnostics.yml`. Binance OK means good to go
3. If Binance fails in either place: switch the `MarketData` provider to another major exchange (through ccxt) that works from both places, then retest

---

## 15. Milestones (build in this order)

| # | Milestone | Done when |
|---|---|---|
| 0 | Repo, folders, `.env.example`, Supabase project, secrets, `diagnostics.yml` | Diagnostics shows Binance OK from GitHub, and the laptop browser test works |
| 1 | Data, features, labels, model, walk-forward backtest (CLI) | Backtest report for BTC, ETH, SOL with every metric in section 7. Lookahead test passes. **Stop and show the results** |
| 2 | Report engine: levels, stop, TPs, call/SKIP, position size, safety | Unit tests pass (TP and sizing examples) |
| 3 | News + AI explanation | Report JSON with AI text. Fallback works when the AI is off |
| 4 | Supabase schema + RLS, worker writes, `analyze.yml`, `paper.yml`, `keepalive.yml` | Reports appear every 4h, paper trades update hourly, `runs` shows heartbeats |
| 5 | Website v1: login, dashboard, live chart with levels, report card, currency toggle | Lighthouse mobile 90+ |
| 6 | Analyze + Backtest buttons | A report appears in about 1 to 2 min through Realtime |
| 7 | Paper accounts, simulation amount, performance page, trade "why" | "Not enough data yet" under 30 trades, scoreboard and patterns after that |
| 8 | Weekly retrain, model versions, edge status banner | A new version is saved every week |

After Milestone 8: paper trade for at least 1 month and 30+ closed trades before the owner uses real money.

---

## 16. Tests

- TP math, stop rules, snapping and position size (examples in 6.6 and 6.8)
- No lookahead: features at time t must not change when future candles change
- Labels: triple barrier, including the same-candle rule
- Paper engine: partial exits, break-even move, stop, time stop, fees
- Cause tags
- AI output validation, number guard and fallback
- Website: typecheck, lint, build

---

## 17. On hold (don't build yet)

- Telegram bot (reports, chart pictures, commands)
- Push notifications (PWA)
- BTC filter for altcoin PUMP calls, big event warnings (FOMC, CPI), quiet hours, "bot is down" alert
- Fear & Greed index, FinBERT scoring for historical news

---

## 18. Known risks

- The model may not beat buy and hold after fees. Treat v1 as learning and an honest test
- Paper results look better than real trading
- GitHub scheduled runs can be late or skipped
- Free plan limits can change (GitHub Models, CryptoPanic, Supabase)
- Binance access can be blocked (US servers, Indonesia)
- News is often already priced in
