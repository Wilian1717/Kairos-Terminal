# Security policy

Kairos Terminal is a private, single-user dashboard. It holds no exchange keys and cannot place orders or move money,
but it does hold its owner's practice trades and settings, so security reports are welcome and taken seriously.

## Supported versions

Only the latest code on the `main` branch is supported. The live site always runs it.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Report it privately through GitHub instead:

1. Open the **Security** tab of this repository.
2. Click **Report a vulnerability**.
3. Describe what you found, how to reproduce it, and what an attacker could do with it.

You should get a first reply within 7 days. This is a personal project maintained on a best-effort basis, so a fix
may take longer, but you'll be kept updated. Please give a reasonable time to fix the problem before talking about it
in public. Reporters are credited in the fix unless they prefer not to be.

## Scope

In scope:

- The code in this repository: the website (`web/`), the worker (`worker/`) and the database rules (`supabase/`).
- Anything that would let someone read or change the owner's data, get around the login, leak a secret, or run code.

Out of scope:

- Attacks on the live site that disrupt it (load tests, denial of service, spam) or try to guess its password.
- Problems in third-party services (Supabase, Vercel, GitHub, Binance, Google) themselves. Please report those to them.
- Findings from automated scanners without a working example of real impact.

Test only against your own copy of the project. Never try to access data that isn't yours.

## How the project protects itself

- Row Level Security on every database table: the public browser key can only read the owner's own rows.
- Sign-ups are switched off; every page and API route checks the login on the server.
- The database service key lives only in GitHub Secrets and never reaches the browser or the website host.
- A per-request nonce Content-Security-Policy, HSTS and frame blocking on every page.
- The repository is public, so worker logs never print prices, calls, balances or results.
- GitHub secret scanning with push protection, and Dependabot security alerts, are switched on.
