# Kairos website

Next.js app for Kairos Terminal. Setup, environment variables and deploy steps
are in the [main README](../README.md).

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint
npm run build
```

- `src/proxy.ts` + `src/lib/supabase/proxy.ts`: login check on every request and
  the Content-Security-Policy with a fresh nonce.
- `src/lib/data.ts`: all database reads (server only, row level security applies).
- `src/app/api/*`: the Analyze and Backtest buttons start GitHub workflows.
- `src/components/chart/*`: the live chart, loaded after the page shell.
