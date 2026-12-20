# Deploying to Vercel

You do this part — it needs your Vercel, GitHub and Supabase accounts, and Claude never handles
a password or a key.

## 1. Supabase (the database)

1. Create a project in a **UK or EU region**, for UK GDPR.
2. Settings → Database → Connection string:
   - **Transaction pooler** (port 6543) → `DATABASE_URL`
   - **Direct connection** (port 5432) → `DIRECT_URL`
   Migrations need the direct one; the app uses the pooled one.
3. The free tier pauses after a week with no traffic. Resume it from the dashboard; nothing is
   lost. Worth checking the morning of 26 December.

## 2. Vercel

1. Import the GitHub repository.
2. Add the environment variables — at minimum `DATABASE_URL`, `DIRECT_URL` and `APP_BASE_URL`
   (your `*.vercel.app` address, no trailing slash). Add the Google Wallet pair when you have it
   (`docs/google-wallet-setup.md`).
3. Deploy. The build runs `prisma generate` automatically through `postinstall`.

## 3. Migrations

Vercel does not run migrations for you. From your machine, with `DIRECT_URL` pointing at the
Supabase database:

```bash
pnpm prisma migrate deploy
```

Then seed the venue and campaign once:

```bash
pnpm prisma db seed
```

The seed is safe to run twice: it upserts, and it will not duplicate the venue or the campaign.
It also creates a `demo` venue for testing, which you can leave alone — customers only reach the
venue whose tag they tap.

## 4. Before the venue uses it

- Sign in at `/sign-in` and check the Today screen loads on the actual counter tablet.
- Walk one full journey on a real phone: tap the tag, register, approve from the tablet, watch
  the card go to 1/6.
- Check the campaign dates on `/dashboard/campaign` match 26 December to 3 January.
- Programme the two NFC tags with `https://<your-domain>/join/welling` and
  `https://<your-domain>/checkin/welling`, and print the matching QR codes.

## 5. Staff accounts

Until the Supabase Auth keys are set, the dashboard uses a development sign-in that lists the
seeded staff. **That sign-in refuses to run in production**: a deployed site with no Supabase
keys has no way in at all. So before the venue opens, either add the Supabase keys and create a
staff account per person, or keep the trial on a local machine.

## 6. Not set up yet

`pnpm wallet:retry` catches up Wallet passes whose update failed. Nothing runs it on a schedule
yet — that needs a decision about a cron route and its secret, and Vercel's free plan only runs
cron once a day.
