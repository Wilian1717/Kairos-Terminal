# Kairos Terminal

> The right moment, or no trade.

A personal crypto analyst dashboard. It makes PUMP / DUMP / SKIP calls, draws
entry, stop and take-profit levels, explains them in plain English, and
paper-trades its own calls with fake money. It never touches real money.

Full plan: [KAIROS_SPEC.md](KAIROS_SPEC.md).

## Status

| Milestone | State |
|---|---|
| 0. Repo, diagnostics | done in code, needs Supabase + secrets |
| 1. Data, model, backtest | next |

## Run the worker locally

```bash
cd worker
python -m venv .venv
.venv/Scripts/activate        # Windows. On Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
pytest -q
python -m kairos diagnostics
```

Copy `.env.example` to `.env` (in the repo root) and fill in what you have.
Missing secrets show as SKIP, not FAIL.

## GitHub setup

1. Create a **public** repo `kairos-terminal` and push this folder.
2. Settings > Secrets and variables > Actions > New repository secret:
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_USER_ID`, `CRYPTOPANIC_TOKEN`, `GEMINI_API_KEY`.
3. Actions > diagnostics > Run workflow. Binance OK means good to go.

---

Kairos is an analysis tool, not financial advice.
