# Looply MERKUR digital loyalty card: technical plan

Dec 20, 2026 · @Ravi Kiran Terikoti

## Summary and scope

Looply is a standalone web platform. It replaces MERKUR Welling’s paper Festive stamp card with a digital card in Apple Wallet and Google Wallet, and staff stamp it after each visit. Claude writes the code in Claude Code; you review it, test it on real phones and own all accounts and secrets.

**What we build**

- Customer registration from an NFC tag or QR code, with no app to download
- A digital card with 6 stamps, in Apple Wallet, Google Wallet and as a web page fallback
- Visit check-in, approved by staff before any stamp is added
- A staff dashboard: pending check-ins, customers, visit history, audit log
- Campaign dates, one stamp per day, a maximum of 6 stamps

**What we don’t touch**

Cash Match tickets, cashout tickets, ticket scanning, payments, gaming machines and the existing casino software. The card is a visit record only and shows “Visit record only. Not a redeemable ticket.”

**Decisions already taken**

- Staff check ID at the door for 18+ and self-exclusion, so the app does not.
- Every stamp needs staff approval. An optional “ID checked” tick records who approved and when.
- Welling first; the database supports more venues from day one.
- The pass carries the venue location only. No promotional nearby notifications in version 1.

**Decisions to approve**

- Registration fields: name and mobile number proposed.
- Does registration count as visit 1, or must the customer check in separately?
- One stamp per card per calendar day: confirm.

## Technology stack

One TypeScript codebase on Vercel holds the customer pages, the staff dashboard, the API and the Apple pass service, with PostgreSQL as the single source of truth. These are current choices, not fixed: any piece can be swapped later, because each outside service sits behind its own interface in the code.

| Layer | Choice | Why |
| --- | --- | --- |
| App framework | Next.js (latest stable, App Router) + TypeScript | Customer pages, dashboard and API in one project |
| Hosting | Vercel | Free to start, HTTPS by default, deploys from GitHub |
| Database | PostgreSQL on Supabase, UK/EU region | Reliable, free tier, data stays in the UK/EU for GDPR |
| Database access | Prisma ORM + migrations | Typed queries, schema kept in the repo |
| Staff login | Supabase Auth (email + password), roles in our database | Individual staff accounts for the audit log |
| Styling | Tailwind CSS | Fast, mobile-first pages |
| Apple Wallet | `passkit-generator` (npm) + Node’s built-in HTTP/2 for push | Builds and signs `.pkpass` files; push needs no extra service |
| Google Wallet | Google Wallet REST API + `google-auth-library` + `jsonwebtoken` | Official API; signed “Add to Google Wallet” links |
| QR scanning on staff tablet | `html5-qrcode` in the browser | Staff scan a customer’s pass with the tablet camera |
| NFC tags | NTAG213/215 with a fixed URL for the pilot; NTAG 424 DNA later | Cheap and quick to get; 424 DNA adds a one-time code per tap |
| Testing | Vitest (rules) + Playwright (journeys) | Stamp rules and key journeys tested before each deploy |
| Code and reviews | GitHub + Claude Code | Claude opens changes, you review and merge |

## System architecture

Every request passes through one API that applies the stamp rules and writes to PostgreSQL; the Wallet passes are updated from the database, never the other way round.

```
Customer phone ──(NFC tap / QR)──▶ Customer pages ─┐
                                                   ▼
Staff tablet ─────────────────────▶ Staff dashboard ─▶ API + stamp rules ◀──▶ PostgreSQL (source of truth)
                                                   │
                                                   ├──▶ Google Wallet API (PATCH pass on each stamp)
                                                   └──▶ Apple push (APNs) ─▶ iPhone fetches new pass
                                                                             from our Apple pass service
```

When staff approve a visit, the API saves the stamp, patches the Google pass and sends an Apple push; the iPhone then downloads the new pass from our Apple pass service.

## Database design

Eight tables hold everything; the Wallet passes are only copies of what the `cards` and `visits` tables say.

| Table | Key columns | Purpose |
| --- | --- | --- |
| `venues` | id, name, slug (`welling`), latitude, longitude | One row per MERKUR branch |
| `campaigns` | id, venue\_id, name, starts\_at, ends\_at, stamp\_count (6), stamp\_labels | Festive card: 26 Dec 2026 to 3 Jan 2027, labels £5 / Stamp only / £5 / Stamp only / £10 / £20 |
| `customers` | id, full\_name, mobile, consent\_at, created\_at | The registered person |
| `cards` | id, customer\_id, campaign\_id, public\_code (DEMO-001), token (random, 128-bit), status, stamps, updated\_at | One card per customer per campaign |
| `visits` | id, card\_id, source (nfc / qr / staff\_scan), status (pending / approved / rejected), requested\_at, decided\_at, staff\_id, id\_checked | Every check-in request and the staff decision |
| `staff` | id, auth\_user\_id, name, role (staff / manager), venue\_id | Dashboard users |
| `apple_devices` | device\_library\_id, push\_token, card\_id | iPhones registered for pass updates |
| `audit_log` | id, staff\_id, action, target, details, at | Every approve, reject, void and setting change |

**Rules enforced in the database, not only in the code**

- One approved visit per card per calendar day (unique index on card and London date).
- `stamps` never goes above the campaign’s `stamp_count`.
- No approval outside the campaign dates; the card shows Expired after 3 January.
- Approval and stamp increase happen in one transaction, so a double tap cannot add two stamps.

## Customer journeys and NFC

Each NFC tag holds one fixed web address, and a printed QR code with the same address sits beside it for phones without NFC. iPhone XS and later read tags without opening an app; Android phones need NFC switched on.

| Tag | Address on the tag |
| --- | --- |
| Card 1: Registration | `https://<domain>/join/welling` |
| Card 2: Check-in | `https://<domain>/checkin/welling` |

**First visit: registration**

1. The customer taps Card 1 or scans its QR code; the registration page opens.
2. They enter name and mobile number and tick the privacy consent.
3. The server creates the customer and card, with a random token and a code such as DEMO-001.
4. The page shows “Add to Apple Wallet” on iPhone or “Add to Google Wallet” on Android, plus a link to the web card.
5. The registration appears on the staff dashboard.

**Return visit: check-in**

1. The customer taps Card 2 or scans its QR code.
2. If this phone registered before, a secure cookie identifies the card. If not, the page asks them to show the QR code on their Wallet pass to staff.
3. A pending check-in appears on the dashboard.
4. Staff approve or reject it, optionally ticking “ID checked”.
5. On approval the stamp is saved, then the Apple or Google pass updates within seconds.

**Fastest route for busy times:** staff tap “Scan card” on the tablet and scan the pass QR code. That creates and approves the visit in one step, with no customer tap needed.

## Google Wallet integration

We use Google’s Loyalty card pass. One “class” holds the campaign design, and each customer gets one “object” that we update with every stamp.

**One-time setup (you)**

1. Create an issuer account in the Google Pay & Wallet Console and note the Issuer ID.
2. In Google Cloud, create a project, enable the Google Wallet API, and create a service account with a JSON key.
3. Add that service account as a user in the Wallet Console.
4. Put the Issuer ID and key into Vercel’s environment variables, never into the code.

**What the code does**

1. Creates one `LoyaltyClass` for the Festive campaign: program name, logo, colours, campaign info and the “not a redeemable ticket” note.
2. On registration, creates a `LoyaltyObject` for the card: customer name, card code, stamps shown as “2 / 6”, the visit list, a QR barcode holding the card token, and the campaign’s valid dates.
3. Builds the “Add to Google Wallet” button: a JSON Web Token signed with the service account, opened as `https://pay.google.com/gp/v/save/<token>`.
4. On each approved stamp, sends a `PATCH` to that object, and the card on the phone updates.

**Going live**

Until Google approves publishing access, the Wallet Console is in demo mode and only test accounts you list there can save the pass. Request publishing access as soon as the pass design is final.

**Location**

Google supports up to 10 `merchantLocations` per class or object for nearby notifications, but [Google decides how close the user must be and writes the notification text](https://developers.google.com/wallet/generic/use-cases/trigger-push-notifications). Version 1 leaves these out, as decided.

## Apple Wallet integration

Apple Wallet uses a signed `.pkpass` file of the “store card” style. To update it, our server sends a push, and the iPhone then downloads the new version from us.

**One-time setup (you)**

1. Join the Apple Developer Program ($99 a year). An organisation account needs a D-U-N-S number; an individual account is faster.
2. Create a Pass Type ID, for example `pass.com.looply.merkur`.
3. Create its certificate from a signing request, download it, and export it as a `.p12` file with its private key.
4. Download Apple’s WWDR intermediate certificate.
5. Put the certificate, key, password and Team ID into Vercel’s environment variables. Claude never sees the password.

**What the pass contains (`pass.json`)**

- Pass Type ID, Team ID, serial number (the card id) and a random authentication token
- `webServiceURL` pointing to our server, so the pass can be updated
- Front: stamps “2 / 6”, customer name, venue, card code; a strip image showing filled stamps (7 ready-made images, 0 to 6)
- Back: the six visit labels, campaign dates and “Visit record only. Not a redeemable ticket.”
- QR barcode with the card token, `expirationDate` of 3 January 2027, and the Welling location
- A change message such as “Stamp 3 recorded”, which shows on the lock screen when the pass updates

**What the code does**

1. Builds and signs the pass with `passkit-generator` and serves it as `application/vnd.apple.pkpass`.
2. Runs Apple’s pass web service:
   - `POST` and `DELETE /v1/devices/{device}/registrations/{passType}/{serial}`: an iPhone registers or removes the pass
   - `GET /v1/devices/{device}/registrations/{passType}`: which passes changed since the last check
   - `GET /v1/passes/{passType}/{serial}`: the latest pass file
   - `POST /v1/log`: error messages from iPhones
3. On each approved stamp, sends an empty push through Apple’s push service to every registered iPhone, using the pass certificate. The iPhone then fetches the new pass.

**Location**

A pass can hold up to 10 locations; iPhone may then show the card on the lock screen near the venue. We include Welling’s location, with no promotional text.

## Staff dashboard

The dashboard is a web page built for a tablet at the counter, with five screens.

| Screen | What staff can do | Who |
| --- | --- | --- |
| Today | See pending check-ins live; approve or reject; tick “ID checked”; “Scan card” with the camera; today’s totals | Staff, manager |
| Customers | Search by name, mobile or card code; see stamps, status and visit history | Staff, manager |
| Activity | Every registration and decision with time and staff name | Staff, manager |
| Campaign | Edit dates and stamp labels; void a stamp given by mistake, with a reason | Manager |
| Export | Download customers and visits as CSV | Manager |

The totals at the top: registered customers, visits today, pending verifications and completed cards, as in your mock-up. Pending check-ins appear without refreshing the page.

## Security and privacy

Staff approval is the main protection: a fixed NFC address can be copied, so no stamp is ever added without a staff member’s decision.

- **Card identity:** every card has a random 128-bit token. No sequential numbers appear in web addresses.
- **Duplicate stamps:** one approved visit per card per day, enforced by the database.
- **Staff accounts:** one login per person, two roles, and every action is written to the audit log.
- **Secrets:** the Apple certificate and Google key live only in Vercel’s environment variables, never in GitHub.
- **Apple web service:** every request must carry the pass’s own authentication token.
- **UK GDPR:** we collect name and mobile only, show a privacy notice with a consent tick, and keep data in a UK/EU region. Retention period to agree with MERKUR; data is deleted or anonymised after it.
- **Age and self-exclusion:** handled by staff ID checks at the door, as decided.
- **Later:** NTAG 424 DNA tags, which add a one-time code to every tap so a copied address stops working.

## Build plan

The code takes about six working days with Claude building and you reviewing each day’s result. The Apple and Google account approvals and the tag delivery set the real launch date.

| Day | Claude builds | You review and test |
| --- | --- | --- |
| 1 | Project setup, database and migrations, stamp rules with tests, registration page, web card page | Run the demo, register test customers, check the rules |
| 2 | Staff login and roles, Today screen, approve/reject, QR scanning, Customers and Activity screens | Approve and reject on a tablet; try to break the rules |
| 3 | Google Wallet class, object, save link and stamp updates | Add the pass on an Android phone (demo mode) and watch it update |
| 4 | Apple pass, strip images, web service endpoints, push updates | Add the pass on an iPhone once the Apple account is paid; until then, test the web card |
| 5 | Deploy to Vercel, Campaign and Export screens, end-to-end tests, fixes | Full journey on real phones at your desk |
| 6 | Fixes from the trial | Program the tags, put up QR codes, staff trial at Welling |

**If the accounts are not approved in time:** launch with the web card and staff stamping, then switch on each Wallet pass when its account is ready. No data is lost, because the database holds the stamps.

## Budget

Development and testing cost £0 on free tools; the only early cost is the Apple Developer account, needed before an iPhone can add the pass.

| Item | Development and testing | Live at the venue |
| --- | --- | --- |
| Hosting | Local computer or Vercel Hobby (free, `.vercel.app` address) | Vercel Pro, $20 a month |
| Database | Supabase Free (pauses after a week unused) | Supabase Pro, $25 a month |
| Google Wallet | Free, demo mode with test accounts | Free after Google approves publishing |
| Apple Wallet | Pass switched off; web card used instead | Apple Developer Program, about £79 a year |
| Domain | Not needed | About £10–15 a year (estimate) |
| NFC | Printed QR codes | Two tags, a few pounds each (estimate) |

First year live: about £430–480, at about £35 a month plus the yearly fees. Prices in dollars move with the exchange rate and VAT. Sources: [Vercel pricing](https://vercel.com/pricing), [Supabase pricing](https://supabase.com/pricing), [Apple Developer fee](https://developer.apple.com/support/purchase-activation).

## Setup and approval checklist

After you approve this plan, Claude writes the `CLAUDE.md` file that tells Claude Code how to build the project.

**Accounts and items you set up**

- [ ] Apple Developer Program membership and Pass Type ID certificate
- [ ] Google Pay & Wallet Console issuer account, Google Cloud project and service account key
- [ ] GitHub repository
- [ ] Vercel account linked to the repository
- [ ] Supabase project in a UK/EU region
- [ ] Domain name (for example `looply.co.uk`)
- [ ] Two NFC tags (NTAG213 or NTAG215) and printed QR codes
- [ ] MERKUR logo and card artwork, with permission to use them
- [ ] Privacy notice text approved by MERKUR

**Decisions to approve**

- [ ] Technology stack as listed
- [ ] Registration fields: name and mobile number
- [ ] Registration counts as visit 1: yes or no
- [ ] One stamp per card per calendar day
- [ ] Optional “ID checked” tick on approval
- [ ] Venue location on the pass, no promotional notifications
- [ ] Data retention period

## Sources

- [Google Wallet: push and nearby notifications](https://developers.google.com/wallet/generic/use-cases/trigger-push-notifications)
- [Google Wallet: MerchantLocation reference](https://developers.google.cn/wallet/reference/rest/v1/MerchantLocation?hl=en)
- [Apple Wallet pass relevance and locations (Spatie docs)](https://spatie.be/docs/laravel-mobile-pass/v1/apple-wallet/pass-relevance)
- [Google Wallet API Terms of Service](https://developers.google.com/wallet/generic/resources/terms-of-service)
