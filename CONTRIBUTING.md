# Contributing

Thanks for your interest in Kairos Terminal. It is a personal project, built for one owner and shared in the open, so
the roadmap follows the owner's needs. Ideas, bug reports and small fixes are very welcome.

Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Before you start

- **Found a bug?** Open an issue with the bug report form. Include steps to reproduce it and what you expected.
- **Have an idea?** Open an issue with the feature form first, so we can agree on it before you write code.
- **Found a security problem?** Don't open an issue. Follow [SECURITY.md](SECURITY.md).

## Rules every change must keep

These come from [KAIROS_SPEC.md](KAIROS_SPEC.md) and are not up for debate in a pull request:

- **No real money.** No exchange API keys, order placement, withdrawals or anything that moves real funds.
- **Spot only.** DUMP is a warning, never a trade. Every trade has a stop loss.
- **Free to run.** No paid APIs or services.
- **Code does the math, AI does the talking.** The AI never decides a call or invents a number.
- **Honest numbers.** Calls are saved before results; no claims from fewer than 30 trades.
- **Thresholds live in one place**, `worker/kairos/config.py`, each with a short comment on why.
- **Plain English in the interface**, in sentence case, for a reader who is new to trading. No em dashes.
- **Secrets stay out of the code**, the logs and the browser. Worker logs never print prices, calls, balances or results.

## Setting up

See [Getting started](README.md#getting-started) in the README. You can run all the tests without any secrets.

## Checks to run before a pull request

```bash
# worker
cd worker
pytest -q

# website
cd web
npx tsc --noEmit
npx eslint src
npm run build
```

GitHub runs the tests and the website checks on every pull request as well.

## Pull requests

- Keep each pull request to one change, and explain the why in its description.
- Add or update tests for worker logic, especially money, trade and safety rules.
- Match the style of the code around your change.
- New database changes go in a new file in `supabase/migrations/` with Row Level Security on any new table.

By contributing, you agree that your work is released under the [MIT License](LICENSE).
