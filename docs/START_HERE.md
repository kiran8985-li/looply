# Start here

## 1. Before Day 1 (owner)

- Create a free Supabase project (UK/EU region). Keep its keys on your computer only.
- Decide: does registration count as visit 1? (Default below: no.)

## 2. Paste this as the first message to Claude Code or Codex

```
Read CLAUDE.md (or AGENTS.md) and docs/PLAN.md fully. Then start Day 1 of the build plan.
Before writing code, show me your plan for Day 1 in a few lines and wait for my OK.
Decision: registration does NOT count as visit 1; the customer checks in separately.
Use free tools only. Wallets stay switched off until their keys are added.
Set up .env.example with variable names only, and tell me exactly which Supabase values
I need to put in .env.local and where to find them.
```

## 3. After each day

- Run `pnpm dev` and test what was built.
- Review the changes, then ask for the next day.
- Never paste keys or passwords into a chat; put them in `.env.local` only.
