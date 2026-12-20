# Looply — MERKUR digital loyalty card

Standalone platform that turns MERKUR Welling's paper Festive stamp card into a digital card
in Apple Wallet and Google Wallet, with NFC/QR check-in and a staff dashboard.

- `CLAUDE.md` — rules for Claude Code
- `AGENTS.md` — the same rules for Codex
- `docs/PLAN.md` — full technical plan (scope, stack, database, journeys, Wallet setup, budget)
- `docs/START_HERE.md` — first prompt to paste into the coding agent
- `docs/decisions.md` — log of decisions and stack changes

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

Status: Day 1 built — schema and migrations, stamp rules with tests, registration and the web
card. Day 2 next: staff login, Today screen, approve/reject.
