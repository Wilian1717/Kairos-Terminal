## What and why

<!-- What does this change do, and why is it needed? -->

## Checks

- [ ] `pytest -q` passes in `worker/` (if the worker changed)
- [ ] `npx tsc --noEmit` and `npx eslint src` pass in `web/` (if the website changed)
- [ ] Tests added or updated for new worker logic
- [ ] No secrets, keys or private data in the code, logs or screenshots
- [ ] Keeps the rules in CONTRIBUTING.md (no real money, free to run, thresholds in `config.py`, plain English)
