# Switching on Google Wallet

Everything below is yours to do — Claude never sees the key. Until both variables are set, the
Wallet button stays hidden and the web card carries the stamps on its own.

## 1. Issuer account

1. Open the [Google Pay & Wallet Console](https://pay.google.com/business/console) and create an
   issuer account.
2. Note the **Issuer ID** (a long number). That is `GOOGLE_WALLET_ISSUER_ID`.

## 2. Service account

1. In [Google Cloud Console](https://console.cloud.google.com), create a project.
2. Enable the **Google Wallet API** for it.
3. Create a **service account**, then a **JSON key** for it. A file downloads. Keep it off email
   and off chat.
4. Back in the Wallet Console, under Users, add that service account's email address as a user
   with permission to manage passes. Without this step every call returns 403.

## 3. Put the key in the environment

The key goes in as one base64 line, so a multi-line PEM survives being an environment variable:

```bash
base64 -w0 service-account.json
```

On macOS, `base64 -i service-account.json` (no `-w0`).

Paste the output into `GOOGLE_SERVICE_ACCOUNT_JSON` in `.env.local`, and the same value into
Vercel's environment variables when you deploy. Then delete the downloaded JSON file.

```
GOOGLE_WALLET_ISSUER_ID=3388000000012345678
GOOGLE_SERVICE_ACCOUNT_JSON=<the base64 line>
```

Restart `pnpm dev`. The "Add to Google Wallet" button appears on the card page.

## 4. Demo mode, and going live

A new issuer account is in demo mode. **Only the Google accounts you list as test accounts in the
Wallet Console can save the pass** — anyone else gets an error. Add your own Google account and
any staff phones you want to test with.

The class is created with `reviewStatus: "UNDER_REVIEW"`. Request **publishing access** in the
Wallet Console once the design is final; Google reviews it before the public can save a pass.
Ask early: the review is the long pole, not the code.

## 5. What the code does

- One `LoyaltyClass` per campaign, created the first time a pass is needed, then left alone.
- One `LoyaltyObject` per card, holding the name, card code, stamps as "2 / 6", the visit list,
  a QR barcode with the card token, and the campaign dates.
- "Add to Google Wallet" creates or refreshes the object through the REST API, then signs a short
  JWT that references it by id and sends the customer to `https://pay.google.com/gp/v/save/<jwt>`.
- On every approved stamp, the object is PATCHed and the card on the phone updates.
- No `merchantLocations`, so no nearby notifications in version 1, as decided.

If Google is unreachable or refuses, the stamp is still saved: the database is the source of
truth, the failure is logged, and the customer sees a short note on the card page.
