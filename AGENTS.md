# AGENTS.md — Looply, a digital loyalty card platform (same rules as CLAUDE.md, for Codex)

This file tells the coding agent (Codex or Claude Code) how to work on this project. Read it fully
before every task. Keep it identical to CLAUDE.md apart from these first lines.

## 1. What we are building

Looply is a **multi-tenant SaaS platform**. Any venue — a bar, a café, an arcade, a gaming venue —
signs up, runs a stamp-card campaign, and their customers carry the card in Apple Wallet, Google
Wallet or as a web page.

- Customers register by tapping an NFC tag (or scanning a QR code) in the venue. They install no app.
- On each return visit they check in, and **staff approve the visit** before a stamp is added.
- A campaign sets its own stamp count, dates and labels.
- Staff use a web dashboard on a tablet.

MERKUR Slots Welling is the **worked example** the platform was designed around, and it is the seed
data. It is not a hard-coded customer: nothing in the code may assume that venue, that campaign or
that industry.

### Hard boundaries (never cross these)

The card is a **visit record**. Looply does not build, integrate with or touch:

- Payments, money movement, or anything redeemable for cash or credit
- A tenant's till, gaming machines or back-office systems

Each tenant has a **sector**. A tenant in `general` (cafés, bars, shops) may offer a reward for a
full card: the app records that staff handed it over and hands over nothing itself. A tenant in
`gambling_betting` **cannot redeem at all** — not by changing a setting — and its card stays a
record of visits.

Each tenant sets its own disclaimer text. The default, and the **mandatory** text for any tenant in
a gambling or betting venue, is:
`Visit record only. Not a redeemable ticket.`

That default is deliberately conservative: loyalty schemes in gambling venues attract regulatory
attention around incentivising play, and a card that records visits and issues nothing is the safe
shape. Do not add a redeemable-reward feature for such a tenant without the owner's explicit
decision, recorded in `docs/decisions.md`.

Age (18+) and self-exclusion checks are the venue's own process, done by staff at the door. The app
does not implement them. An optional "ID checked" tick on the approval screen records who checked
and when.

## 2. Roles

- **Claude (developer):** writes code, tests, migrations and docs, in small reviewable changes.
- **Owner (reviewer):** the product owner. Reviews every change, tests on real phones, owns all
  accounts, certificates, keys and passwords. Claude never asks for or handles a password, private
  key or certificate content, and never asks for one to be pasted into a chat.

## 3. Technology (current choices, NOT mandatory)

The stack below is the current choice and **can be changed at any time** by the owner. Keep the code
structured so that swapping one piece touches as few files as possible (see section 4).

| Layer | Current choice |
| --- | --- |
| Framework | Next.js (latest stable, App Router) + TypeScript (strict) |
| Hosting | Vercel |
| Database | PostgreSQL (Supabase, UK/EU region) |
| ORM / migrations | Prisma |
| Staff auth | Supabase Auth (email + password); roles stored in our `staff` table |
| Styling | Tailwind CSS |
| Apple Wallet | `passkit-generator` + Node's built-in `http2` for APNs push |
| Google Wallet | Google Wallet REST API, `google-auth-library`, `jsonwebtoken` |
| QR scanning | `html5-qrcode` (browser camera on the staff tablet) |
| Tests | Vitest (unit/rules), Playwright (end-to-end journeys) |
| Package manager | pnpm |

Before replacing or adding a major dependency, **ask the owner first** and record the decision in
`docs/decisions.md` (date, what changed, why).

### Free tools for development and testing (default)

Development and testing must cost £0. Do not add any paid service, paid plan or paid library
without the owner's approval.

| Need | Free option used during development |
| --- | --- |
| Hosting | Local `pnpm dev`; Vercel Hobby with the free `*.vercel.app` address for phone testing |
| Database | Supabase Free project (it pauses after a week unused; just resume it) |
| Google Wallet | Wallet Console demo mode with the owner's test Google accounts |
| Apple Wallet | **Switched off** until the owner adds the Apple certificate (see feature flags) |
| NFC | Printed QR codes pointing at the same URLs; real tags later |
| Domain | Not needed; use the `*.vercel.app` address |

Paid plans (Vercel Pro, Supabase Pro, Apple Developer Program, a domain) come only when going live,
and only after the owner approves them.

### Feature flags

Each Wallet is switched on automatically only when its environment variables are present:

- `isAppleWalletEnabled()` → true only if all `APPLE_*` variables are set
- `isGoogleWalletEnabled()` → true only if all `GOOGLE_*` variables are set

When a Wallet is off: hide its "Add to Wallet" button, skip its update calls, and keep the web card
(`/card/[token]`) working. Write the Apple code fully, with unit tests against a mocked signer, so it
works as soon as the certificate is added. The app must build, run and pass all tests with **no**
Wallet variables set.

## 4. Architecture rules (to keep the stack swappable)

- **The database is the single source of truth.** Wallet passes are copies generated from it.
  Never read stamp counts back from a Wallet.
- **All business rules live in `src/domain/`**, as plain TypeScript with no framework, database or
  vendor imports. This is where stamp rules are written and unit-tested.
- **Every external service sits behind an interface** in `src/ports/`, with implementations in
  `src/adapters/`:
  - `CardRepository`, `VisitRepository`, … → `adapters/db/prisma/`
  - `WalletProvider` (create pass, update pass, get "add to wallet" link) → `adapters/wallet/apple/`,
    `adapters/wallet/google/`
  - `StaffAuth` → `adapters/auth/supabase/`
  Swapping Prisma, Supabase or a Wallet library must only touch its adapter folder and the wiring in
  `src/config/container.ts`.
- Route handlers and pages stay thin: validate input (zod), call a domain service, return the result.
- Wallet updates never run inside the transaction that saved the stamp: a Wallet being slow must
  not hold a staff member at the counter, and must never roll back a stamp. What DOES go in that
  transaction is an **outbox event** saying the pass is out of date, so the work survives the
  process stopping a moment after the commit. A drain does it, with backoff, and stops visibly.

### Suggested layout

```
src/
  app/                  # Next.js routes
    join/[venue]/       # registration (NFC tag 1 / QR)
    checkin/[venue]/    # check-in (NFC tag 2 / QR)
    card/[token]/       # web card fallback
    dashboard/          # staff screens: today, customers, activity, campaign, export
    api/
      apple/v1/...      # Apple pass web service (see section 7)
      ...
  domain/               # stamp rules, campaign rules, types — no vendor imports
  ports/                # interfaces
  adapters/             # db, wallet/apple, wallet/google, auth
  config/               # env parsing (zod), dependency wiring
prisma/                 # schema + migrations + seed
tests/                  # vitest + playwright
docs/decisions.md       # architecture decision log
```

## 5. Data model

Every row that belongs to a tenant reaches its `organisation` through `venue`. Nothing customer-
facing may be read without a tenant in scope — see rule 12.

| Table | Key columns |
| --- | --- |
| `organisations` | id, name, slug, **sector**, disclaimer, brand colours, created_at — one per paying customer |
| `venues` | id, organisation_id, name, slug, **time_zone**, latitude, longitude |
| `campaigns` | id, venue_id, name, starts_at, ends_at, stamp_count, stamp_labels (json), reward_label, reward_expiry_days |
| `customers` | id, full_name, mobile, consent_at, created_at |
| `cards` | id, customer_id, campaign_id, public_code (e.g. `WEL-0001`), token (random 128-bit, unique), status (active / completed / expired), stamps, completed_at, updated_at |
| `redemptions` | id, card_id, staff_id, reward_label, stamps_used, completed_at, redeemed_at — one per completion |
| `outbox_events` | id, type, dedupe_key, payload, status, attempts, available_at, last_error, processed_at — work written in the transaction that caused it |
| `stamp_ledger` | id, card_id, delta, balance_after, kind (stamp / reversal / redemption), visit_id, redemption_id, staff_id, local_date, reason, at — **append-only** |
| `visits` | id, card_id, source (nfc / qr / staff_scan), status (pending / approved / rejected / voided), requested_at, decided_at, staff_id, id_checked, reason |
| `staff` | id, auth_user_id, name, email, role (staff / manager), organisation_id, venue_id |
| `apple_devices` | device_library_id, push_token, card_id (unique pair device + card) |
| `audit_log` | id, staff_id, action, target_type, target_id, details (json), at |

Campaign stamp labels are **display text only**; the app issues nothing. The seeded MERKUR example
uses `£5 Cash Match`, `Stamp only`, `£5 Cash Match`, `Stamp only`, `£10 Cash Match`, `£20 Cash Match`
— an illustration of a tenant's own wording, not a feature of the platform.

## 6. Business rules (must be enforced in the domain AND the database)

1. A stamp is added only when a staff member approves a visit.
2. At most **one approved visit per card per calendar day**, in the **venue's own time zone**
   (unique index on card + the local date of approval). Never UTC, and never London's day for a
   venue that is not in London: see `src/domain/calendar.ts`.
3. `stamps` never exceeds the campaign's `stamp_count`. At the last stamp the card becomes
   `completed` and records `completed_at`. `stamps` is a **cache of the ledger**, written in the
   same transaction as the movement that explains it — see rule 11.
4. No approvals before `starts_at` or after `ends_at`. After the end date the card shows `expired`.
5. Approval and the stamp increment happen in **one transaction**, so double taps cannot add two stamps.
6. Voiding a stamp is manager-only, needs a reason, and is written to `audit_log`.
7. Every approve, reject, void and settings change is written to `audit_log` with the staff id.
8. A pending check-in goes stale after an hour. A tap is a claim to be standing at the counter
   now, so it cannot be approved that evening or the following week.
9. A reward is handed over only for a card that actually filled up, once per completion (unique
   index on card + completion), and **never at all for a tenant whose sector is
   `gambling_betting`**. That is not a setting a manager can change.
11. **The stamp ledger is append-only.** Every movement of a card's balance is an entry with a
   running balance; nothing is ever updated or deleted, and triggers enforce that. A correction
   is a new entry with a negative delta. The system check reports any card whose count its
   ledger does not explain, and that number is expected to be zero for ever.
12. **No tenant ever sees another tenant's data.** Every read and write of customer, card, visit or
   campaign data is scoped to one organisation, enforced in the repository layer rather than
   remembered at each call site. A missing scope is not a bug to fix later; it is the one failure
   that ends the product. Every repository that touches tenant data gets a test that tries to read
   across tenants and fails.

Open decisions (ask the owner, do not assume): registration fields beyond name + mobile; data
retention, which as a processor is now per tenant; whether Google Wallet runs on one issuer account
for every tenant or each tenant brings their own.

Settled: registration counts as visit 1, as a pending visit that still needs staff approval
(20 Dec 2026).

## 7. Wallet integration notes

Verify every detail below against Apple's and Google's current developer docs before implementing.

### Google Wallet (Loyalty card)
- The issuer model is undecided: one Looply issuer for every tenant, or one per tenant. Keep the
  adapter issuer-agnostic — the issuer id is a parameter, never a constant.
- One `LoyaltyClass` per campaign; one `LoyaltyObject` per card (`<issuerId>.<cardId>`).
- Object holds: account name, card code, stamps as "n / 6", visit list (text modules), QR barcode =
  card token, valid time interval = campaign dates.
- "Add to Google Wallet": a JWT signed with the service account → `https://pay.google.com/gp/v/save/<jwt>`.
- On each approved stamp: `PATCH` the object.
- No `merchantLocations` / nearby notifications in version 1.
- Until publishing access is granted, only test accounts listed in the Wallet Console can save passes.

### Apple Wallet (store card)
- Signed `.pkpass` served as `application/vnd.apple.pkpass`.
- `pass.json`: passTypeIdentifier, teamIdentifier, serialNumber (card id), authenticationToken
  (random, ≥ 16 chars), webServiceURL, QR barcode (card token), expirationDate, venue location,
  front fields (stamps, name, venue, code), back fields (labels, dates, disclaimer), changeMessage
  such as `Stamp %@ recorded`.
- Strip image shows filled stamps: 7 pre-rendered images (0–6).
- Pass web service endpoints (all require `Authorization: ApplePass <authenticationToken>`):
  - `POST /v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}`
  - `DELETE` same path
  - `GET /v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}?passesUpdatedSince=`
  - `GET /v1/passes/{passTypeIdentifier}/{serialNumber}` (honour `If-Modified-Since`)
  - `POST /v1/log`
- On each approved stamp: send an empty APNs push (topic = pass type id, pass certificate auth) to
  every registered push token; the device then fetches the new pass.

## 8. Security and privacy

- **Never commit secrets.** All keys and certificates come from environment variables (section 9).
  `.env*` files are git-ignored; keep `.env.example` with names only, no values.
- Card tokens: `crypto.randomBytes(16)` encoded base64url. Never put sequential ids in public URLs.
- Customer data: name + mobile only. Show the privacy notice and require the consent tick.
- Staff routes require login; manager-only actions check the role on the server, not just in the UI.
- Rate-limit registration and check-in endpoints.
- Validate all input with zod. Never log tokens, mobile numbers or keys.

## 9. Environment variables

```
DATABASE_URL=
DIRECT_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
APP_BASE_URL=
APPLE_PASS_TYPE_ID=
APPLE_TEAM_ID=
APPLE_PASS_CERT_PEM=        # base64
APPLE_PASS_KEY_PEM=         # base64
APPLE_PASS_KEY_PASSPHRASE=
APPLE_WWDR_CERT_PEM=        # base64
GOOGLE_WALLET_ISSUER_ID=
GOOGLE_SERVICE_ACCOUNT_JSON= # base64
```

If a Wallet's variables are missing, that Wallet is switched off (see "Feature flags" in section 3)
and the web card still works.

## 10. Commands

```
pnpm install
pnpm dev                 # local dev server
pnpm test                # vitest
pnpm test:e2e            # playwright
pnpm lint && pnpm typecheck
pnpm prisma migrate dev  # create/apply migrations locally
pnpm prisma db seed      # demo venue, campaign, staff and fictional customers
pnpm outbox:drain        # do the queued background work once
pnpm demo:reset          # clear the demo venues only
```

## 11. How to work

- Work in **small changes**, one feature per branch/PR, following the build plan below.
- Before coding a feature, state the plan in 3–6 lines; after coding, summarise what changed and how
  the owner can test it.
- Every domain rule gets unit tests. Every customer or staff journey gets a Playwright test.
- Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before saying a task is done.
- Seed data uses clearly fictional names (e.g. "Demo Alex").
- Do not change the scope boundaries in section 1 or the rules in section 6 without the owner's approval.
- If something is unclear, ask the owner rather than guessing.

### Where the build has got to

Built: the schema and stamp rules; registration and the web card; the staff dashboard (sign-in,
Today, approve/reject, scan, Customers, Activity, Campaign, Export); Google Wallet with retry and
catch-up. Apple Wallet is written up but deferred by the owner, with its table and variable names
kept in place.

Next, in order:

1. **Tenancy.** The `organisations` layer, isolation enforced in the repositories, and tests that
   try to cross between tenants.
2. **Branding per tenant.** Name, logo, colours and disclaimer come from the organisation. No
   tenant's name appears in the code.
3. **Onboarding.** A venue signs itself up: organisation, venue, campaign, staff accounts, tags.
4. **Running it.** Staff accounts screen, a health check that reports configuration without
   printing a secret, and a schedule for `pnpm wallet:retry`.
5. **Commercial.** Billing, custom domains, the Google Wallet issuer decision.

### Definition of done
- Works on iPhone Safari and Android Chrome, and on a tablet for the dashboard.
- Tests pass, no type or lint errors, no secrets in the diff.
- The owner has reviewed it.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
