# Looply — MERKUR digital loyalty card

Standalone platform that turns MERKUR Welling's paper Festive stamp card into a digital card
in Apple Wallet and Google Wallet, with NFC/QR check-in and a staff dashboard.

- `CLAUDE.md` — rules for Claude Code
- `AGENTS.md` — the same rules for Codex
- `docs/PLAN.md` — full technical plan (scope, stack, database, journeys, Wallet setup, budget)
- `docs/START_HERE.md` — first prompt to paste into the coding agent
- `docs/decisions.md` — log of decisions and stack changes
- `docs/google-wallet-setup.md` — the owner's one-time Google Wallet setup

## Running it

```
pnpm install
cp .env.example .env.local   # fill in DATABASE_URL and DIRECT_URL
pnpm prisma migrate dev
pnpm prisma db seed
pnpm dev
```

Then open `/join/demo` to walk the journey today, or `/join/welling` for the real Festive
campaign (it opens on 26 December).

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
| `/sign-in` | Staff | Staff sign-in |
| `/dashboard` | Staff | Today: pending check-ins, approve/reject, scan card, totals |
| `/dashboard/customers` | Staff | Search by name, mobile or card code |
| `/dashboard/activity` | Staff, manager | Every decision; managers can void a stamp |

`pnpm demo:reset` clears the testing venue when it fills up with demo rows.

Google Wallet is switched on by two environment variables; see `docs/google-wallet-setup.md`.
With neither Wallet configured the web card carries the stamps on its own.

Status: Days 1 to 3 built, plus the Wallet retry work. Apple Wallet is deferred by the owner;
Day 5 next: deploy to Vercel, Campaign and Export screens, end-to-end tests.
