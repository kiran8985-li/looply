# Looply — digital loyalty cards for any venue

A multi-tenant platform. Any business — a café, a bar, an arcade — signs itself up, runs a stamp
card, and its customers carry that card on their phone. Customers install nothing: they tap an
NFC tag or scan a QR code on the counter, and staff approve each visit before a stamp is added.

MERKUR Slots Welling is the worked example in the seed data, not a hard-coded customer. Nothing
in the code assumes that venue, that campaign or that industry.

- `CLAUDE.md` — rules for Claude Code
- `AGENTS.md` — the same rules for Codex
- `docs/PLAN.md` — full technical plan (scope, stack, database, journeys, Wallet setup, budget)
- `docs/START_HERE.md` — first prompt to paste into the coding agent
- `docs/decisions.md` — log of decisions and stack changes
- `docs/google-wallet-setup.md` — the owner's one-time Google Wallet setup
- `docs/deploying.md` — Supabase, Vercel, migrations and the pre-opening checks

## Running it

You need Node 22, pnpm, and a PostgreSQL database. The quickest database is a free Supabase
project; `docker run --name looply-db -e POSTGRES_PASSWORD=looply -p 5432:5432 -d postgres:16`
also works.

```
pnpm install
cp .env.example .env.local   # DATABASE_URL and DIRECT_URL are the only two you need
pnpm prisma migrate deploy
pnpm prisma db seed
pnpm dev
```

Open `/join/demo` to walk a customer journey, then `/sign-in` as `demo.pat@example.invalid` —
outside production there are no passwords, so an email alone signs you in.

```
pnpm lint && pnpm typecheck && pnpm test
pnpm test:e2e                # needs a seeded database
```

## Screens

| Path | Who | What |
| --- | --- | --- |
| `/join/[venue]` | Customer | Registration, from NFC tag 1 or its QR code |
| `/checkin/[venue]` | Customer | Check-in, from NFC tag 2 or its QR code |
| `/card/[token]` | Customer | The web card: stamps, visits, disclaimer |
| `/` | Anyone | Landing page |
| `/signup` | Anyone | Self-serve: a business creates its organisation, venue, campaign and first manager |
| `/sign-in` | Staff | Staff sign-in |
| `/dashboard` | Staff | Today: pending check-ins, approve/reject, scan card, totals |
| `/dashboard/customers` | Staff | Search by name, mobile or card code |
| `/dashboard/activity` | Staff, manager | Every decision; managers can void a stamp |
| `/dashboard/new-customer` | Staff | Register someone at the counter; they agree and scan a QR |
| `/dashboard/tags` | Staff | The join and check-in posters, ready to print |
| `/dashboard/campaign` | Manager | Campaign dates, stamp count and labels; start the next card |
| `/dashboard/settings` | Manager | Name, logo, colours, disclaimer, time zone and country |
| `/dashboard/export` | Manager | Customers and visits as CSV |
| `/dashboard/staff` | Manager | Add, promote and remove the people who can sign in |
| `/dashboard/health` | Manager | What is configured and working, with no secrets on the page |
| `/admin` | Platform admin | Every business in counts. 404 for everyone else |

`pnpm demo:reset` clears the testing venue when it fills up with demo rows.

## What is switched off until its keys arrive

Each of these is written and tested; none of them stops the app running.

| | Needs | Without it |
| --- | --- | --- |
| Google Wallet | `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON` | Button hidden; the web card carries the stamps |
| Apple Wallet | The `APPLE_*` variables and a certificate | Same. Deferred by the owner |
| Password sign-in | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Development sign-in: an email and no password |
| Platform overview | `PLATFORM_ADMIN_EMAILS` | `/admin` is a 404 for everybody |

`DEMO_MODE=true` runs a public demo with passwordless sign-up, marked on every screen. Supabase
Auth always wins where it is configured, so it cannot weaken a real deployment.

`pnpm demo:reset` clears the testing venue when it fills up with demo rows. Deploying is the
owner's step — see `docs/deploying.md`.
