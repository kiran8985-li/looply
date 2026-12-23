# Decisions log

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-20 | Staff check ID at the door for 18+ and self-exclusion; the app does not | Existing venue process covers it |
| 2026-12-20 | Every stamp needs staff approval | Fixed NFC URLs can be copied |
| 2026-12-20 | Welling first, database ready for more venues | Pilot scope |
| 2026-12-20 | Venue location on pass, no promotional notifications | Compliance |
| 2026-12-20 | Stack (Next.js, Vercel, Supabase, Prisma) is a current choice, not fixed | Owner may change it any time |
| 2026-12-20 | Development and testing on free tools; Apple Wallet off until certificate | Keep build cost at £0 |
| 2026-12-20 | **Registration counts as visit 1** | Owner decision. The customer does not have to tap the check-in tag again on the day they sign up |
| 2026-12-20 | Registration still creates a *pending* visit, not an automatic stamp | Rule 1 is unconditional: a fixed NFC address can be copied, so no stamp without a staff decision. Registration shows up on the Today screen like any other check-in |
| 2026-12-20 | Registration fields stay name + mobile only | Smallest data set that still identifies a customer at the counter. Not yet confirmed by the owner |
| 2026-12-20 | Retention period not yet in the schema; no deletion job | Still to agree with MERKUR. Raise again at Day 5 so it ships before launch |
| 2026-12-20 | One card per mobile number per campaign, enforced in the database | A second tap of the registration tag returns the existing card instead of making a duplicate |
| 2026-12-20 | Prisma 7 keeps connection URLs out of `schema.prisma` | Prisma 7 requires them in `prisma.config.ts` and a driver adapter (`@prisma/adapter-pg`) in the client. Not a choice, a version requirement; it touches only `prisma.config.ts` and `src/adapters/db/prisma/client.ts` |
| 2026-12-20 | A second seeded venue, `demo`, whose campaign runs now | The Festive campaign starts 26 December, so `/join/welling` honestly shows "not open yet". `/join/demo` lets the whole journey be tested before then |
| 2026-12-20 | Registration rate limit: 30 attempts per 10 minutes per venue and address, held in memory | Customers on the venue's wifi share one address, so a tight limit would block real sign-ups. Staff approval is the real protection. Swap for a shared store if the pilot shows it is needed |
| 2026-12-20 | ESLint 10 with `eslint-config-next`'s own flat config, no `FlatCompat` | `next lint` is gone in Next 16 and the compat layer crashes on ESLint 10 |
| 2026-12-20 | Staff sign-in: Supabase Auth when its keys are present, a development sign-in when they are not, and **no sign-in at all** in production without them | The dashboard must be buildable and reviewable on free tools. Falling back to a passwordless sign-in in production would be a hole, so the container refuses to build it there |
| 2026-12-20 | Dashboard sessions in a `staff_sessions` table, cookie value stored as a SHA-256 hash | Backs the development sign-in. A leaked database backup hands over no working session |
| 2026-12-20 | A Supabase user with no `staff` row is refused and signed back out | Being able to sign in to Supabase is not the same as being staff at a venue |
| 2026-12-20 | Voiding a stamp clears the visit's `approved_date` | Frees that London day again, so a correct stamp can replace the mistaken one the same day |
| 2026-12-20 | Today screen polls every 5 seconds rather than using a live connection | Pending check-ins appear without a refresh, with no extra service to pay for or run. Revisit if the counter feels slow |
| 2026-12-20 | Approve and reject are one server action, with the result shown above the list | The decided row leaves the list immediately, so a message inside it is unmounted before staff can read it |
| 2026-12-20 | Registration rate limit is configurable (`JOIN_RATE_LIMIT_PER_10_MIN`, default 60) | Customers on the venue's wifi share one address; a fixed low limit would block a busy night |
| 2026-12-20 | `pnpm demo:reset` clears the `demo` venue only | Testing fills the dashboard with demo rows. Welling's data is never in its scope |
| 2026-12-20 | Google Wallet field names checked against the live REST reference, not from memory | Needed `developers.google.com`, which the sandbox blocked; a new cloud environment allows it. Confirmed `loyaltyPoints.balance.string`, the `Image`/`ImageUri` nesting, `TimeInterval` taking full ISO 8601 `DateTime`, and the `State` and `ReviewStatus` enums |
| 2026-12-20 | The pass object is created through the REST API, and the save link only references it by id | Putting the whole object in the JWT makes a URL long enough for browsers to refuse. A guard throws if the link ever exceeds 1800 characters |
| 2026-12-20 | The "Add to Google Wallet" button is a redirect through `/api/wallet/google`, not a signed link in the page | The JWT is built when the customer taps, so it never sits in the page's HTML |
| 2026-12-20 | A Wallet failure shows a short note on the card and keeps the stamp | The database is the source of truth; Google being down must never cost a customer a stamp |
| 2026-12-20 | `updatePass` does nothing when the object does not exist | The customer may never have saved the pass. Not an error |
| 2026-12-20 | Classes are created with `reviewStatus: UNDER_REVIEW` | Google reviews the design before the public can save a pass; until then only Wallet Console test accounts can |

| 2026-12-20 | Wallet pushes retry twice (250 ms, 750 ms), then a failure is saved in `wallet_sync_failures`; `pnpm wallet:retry` catches the passes up | A Wallet failure must never undo a stamp, but a pass left one stamp behind should not stay that way. The record holds no pass content: catch-up rebuilds from the database, the source of truth. Not scheduled yet; a cron route needs a secret and is a Day 5 decision |
| 2026-12-20 | Google class is patched when what Google holds differs from the campaign; `reviewStatus` is never sent back | Campaign edits (Day 5) must reach saved passes. Google moves the review status forward itself |
| 2026-12-20 | `accountName` shortened to 20 characters ("Alexander H."); web card link added to the object as `linksModuleData` | Google's guidance for small screens; the link goes on the object because the card token is a per-customer secret |
| 2026-12-20 | Google API calls time out after 10 seconds | `fetch` has no timeout of its own, and calls are now retried. Without this, Google hanging would hold up the staff member who just tapped Approve, three times over |
| 2026-12-20 | Apple Wallet deferred; its dead "Add to Apple Wallet" button and wiring removed | Owner's call. The button pointed at `/api/wallet/apple`, which does not exist, so any customer tapping it would have hit a 404 once the APPLE_* variables were set. The `apple_devices` table, the `APPLE_*` variable names and the Apple notes in CLAUDE.md stay, so the work can resume without a destructive migration |
| 2026-12-20 | A campaign's stamp count cannot be lowered below the most stamps any customer already holds | Rule 3 and the database trigger would refuse it anyway; the Campaign screen explains it in words a manager can act on, rather than failing with a database error |
| 2026-12-20 | CSV cells starting with `=`, `+`, `-` or `@` are prefixed with an apostrophe | A reason typed by staff must never run as a formula when the export is opened in Excel |
| 2026-12-20 | Every CSV download is written to the audit log with the staff id and the row count, never the rows | The export holds names and mobile numbers, so who took a copy and when is worth knowing |
| 2026-12-20 | Shortening a campaign's stamp count now names the labels it would remove and asks the manager to confirm | Noticed while screenshotting Day 5: a mistyped number threw away labels with one click. The confirmation is enforced on the server, not only in the form, and only counts labels that actually say something — dropping a blank one needs no ceremony |
| 2026-12-20 | Campaign and Export end-to-end tests run on the tablet project only, and say so when skipped | Those screens are used on the counter tablet, which is what the definition of done asks for. Under phone emulation `min-h-dvh` makes the page report a taller window than the emulated viewport, so the button at the end of the form sits where Playwright cannot scroll. Skipping loudly beats passing quietly |
| 2026-12-21 | Looply is a multi-tenant SaaS, not a MERKUR build. MERKUR Welling becomes the worked example and seed data | Owner's call. CLAUDE.md and AGENTS.md rewritten to match: nothing in the code may assume that venue, campaign or industry |
| 2026-12-21 | An `organisations` table above venues; staff belong to one | A tenant needs somewhere to hang its branding, disclaimer and, later, its billing. Venues alone could not express a chain |
| 2026-12-21 | Tenant isolation is a required argument, not a remembered filter | Every staff-facing repository method takes a `TenantScope`. Forgetting it is a compile error, not a data leak. The one unscoped read, for the Wallet catch-up job, is named `findByCardIdAcrossTenants` so it is greppable and has to be justified |
| 2026-12-21 | The migration backfills one organisation PER EXISTING VENUE, not one for all | Folding two businesses into one tenant would let each read the other's customers. A chain can be merged afterwards, deliberately |
| 2026-12-21 | A database trigger refuses a staff row whose organisation is not the one owning their venue | Otherwise a row could read one tenant's dashboard while belonging to another |
| 2026-12-21 | The seed creates TWO tenants | A single-tenant seed lets a missing scope pass every test, which is the bug this work exists to prevent |
| 2026-12-21 | The disclaimer, brand colours and logo move to the organisation | "Visit record only. Not a redeemable ticket." is a gambling-venue safeguard and reads as nonsense on a café's card. It stays the default, and mandatory for betting venues |
| 2026-12-21 | Branding comes from the organisation: name, disclaimer, brand colour and logo | A prospect's demo cannot say MERKUR on it. The customer pages, the dashboard header and the Google pass all read the tenant's own row |
| 2026-12-21 | Self-serve sign-up creates organisation, venue, campaign and first manager in one transaction | A half-made business — a venue with no campaign, or a manager who cannot sign in — is worse than no business |
| 2026-12-21 | `DEMO_MODE=true` opts a deployment into passwordless sign-up, and says so on every screen | A client-facing demo needs a way in without Supabase. Making it an explicit switch, rather than a fallback, keeps a real deployment shut by default; Supabase Auth always wins where configured |
| 2026-12-21 | The development sign-in asks for an email instead of listing the staff to pick from | The list showed every tenant's staff names to any visitor — a tenant leak on the one page that has no tenant yet. Found when a second business's manager appeared in the test's sign-in list |
| 2026-12-21 | A new tenant starts on the conservative disclaimer and default labels | They can change the wording; they cannot start with none |
| 2026-12-23 | A tenant can never be left without a manager | Only a manager can edit the campaign, export, void a stamp or add staff, so demoting or removing the last one locks the business out of its own dashboard with no way back in |
| 2026-12-23 | Nobody can remove their own account | A manager removing themselves is the same lock-out by another route |
| 2026-12-23 | The system check reports presence and behaviour, never a value | Its purpose is to be screenshotted and sent to someone helping, so no key, token or connection string may appear on it. A test asserts that |
| 2026-12-23 | Adding staff with Supabase configured creates the team row only | They still need a Supabase account with the same email. The screen says so rather than appearing to work |

