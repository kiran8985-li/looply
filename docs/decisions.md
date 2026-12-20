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
