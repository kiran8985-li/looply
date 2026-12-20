/**
 * The customer journey: tap the registration tag, sign up, land on the card.
 * Needs a seeded database (pnpm prisma db seed) and runs against `pnpm dev`.
 */

import { expect, test } from "@playwright/test";

function uniqueMobile(): string {
  // 07700 9xxxxx is Ofcom's range reserved for drama and testing.
  const n = Math.floor(Math.random() * 900000) + 100000;
  return `07700 9${String(n).padStart(5, "0").slice(0, 5)}`;
}

test.describe("registration", () => {
  test("a customer signs up and gets a card with no stamps yet", async ({ page }) => {
    await page.goto("/join/demo");

    await expect(page.getByRole("heading", { name: /Festive/i })).toBeVisible();
    await expect(page.getByText("Visit record only. Not a redeemable ticket.")).toBeVisible();

    await page.getByRole("textbox", { name: "Full name" }).fill("Demo Playwright");
    await page.getByRole("textbox", { name: "Mobile number" }).fill(uniqueMobile());
    await page.getByRole("checkbox", { name: /privacy|I agree/i }).check();
    await page.getByRole("button", { name: /Get my card/i }).click();

    await expect(page).toHaveURL(/\/card\//);
    await expect(page.getByText("0 / 6")).toBeVisible();
    await expect(page.getByText(/DEM-\d{4}/)).toBeVisible();
    // Registration counts as visit 1, and visit 1 waits for staff approval.
    await expect(page.getByText(/waiting for a member of staff/i)).toBeVisible();
    await expect(page.getByText("Visit record only. Not a redeemable ticket.")).toBeVisible();
  });

  test("the form refuses a bad mobile number and keeps the customer on the page", async ({ page }) => {
    await page.goto("/join/demo");
    await page.getByRole("textbox", { name: "Full name" }).fill("Demo Playwright");
    await page.getByRole("textbox", { name: "Mobile number" }).fill("12345");
    await page.getByRole("checkbox", { name: /privacy|I agree/i }).check();
    await page.getByRole("button", { name: /Get my card/i }).click();

    await expect(page).toHaveURL(/\/join\/demo/);
    await expect(page.getByRole("alert")).toContainText(/UK mobile number/i);
  });

  test("the form refuses a missing consent tick", async ({ page }) => {
    await page.goto("/join/demo");
    await page.getByRole("textbox", { name: "Full name" }).fill("Demo Playwright");
    await page.getByRole("textbox", { name: "Mobile number" }).fill(uniqueMobile());
    // Consent left unticked; the browser's own required check is bypassed by noValidate,
    // so the server has to catch it.
    await page.getByRole("button", { name: /Get my card/i }).click();

    await expect(page).toHaveURL(/\/join\/demo/);
    await expect(page.getByRole("alert")).toContainText(/privacy notice/i);
  });

  test("an unknown card token shows the not-found page", async ({ page }) => {
    const response = await page.goto("/card/not-a-real-token");
    expect(response?.status()).toBe(404);
    await expect(page.getByText(/could not find that card/i)).toBeVisible();
  });

  test("the same mobile number does not create a second card", async ({ page }) => {
    const mobile = uniqueMobile();

    await page.goto("/join/demo");
    await page.getByRole("textbox", { name: "Full name" }).fill("Demo Twice");
    await page.getByRole("textbox", { name: "Mobile number" }).fill(mobile);
    await page.getByRole("checkbox", { name: /privacy|I agree/i }).check();
    await page.getByRole("button", { name: /Get my card/i }).click();
    await expect(page).toHaveURL(/\/card\//);
    const firstUrl = page.url();

    await page.goto("/join/demo");
    await page.getByRole("textbox", { name: "Full name" }).fill("Demo Twice");
    await page.getByRole("textbox", { name: "Mobile number" }).fill(mobile);
    await page.getByRole("checkbox", { name: /privacy|I agree/i }).check();
    await page.getByRole("button", { name: /Get my card/i }).click();

    await expect(page).toHaveURL(/welcomeBack=1/);
    expect(page.url().split("?")[0]).toBe(firstUrl.split("?")[0]);
  });
});

test.describe("wallet buttons", () => {
  test("no Wallet is offered while neither is configured, and the card still works", async ({
    page,
  }) => {
    await page.goto("/join/demo");
    await page.getByRole("textbox", { name: "Full name" }).fill("Demo NoWallet");
    await page.getByRole("textbox", { name: "Mobile number" }).fill(uniqueMobile());
    await page.getByRole("checkbox", { name: /privacy|I agree/i }).check();
    await page.getByRole("button", { name: /Get my card/i }).click();
    await page.waitForURL(/\/card\//);

    await expect(page.getByRole("link", { name: /Add to Google Wallet/i })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Add to Apple Wallet/i })).toHaveCount(0);
    await expect(page.getByText(/not switched on yet/i)).toBeVisible();
    // The stamps are the real record, with or without a Wallet.
    await expect(page.getByText("0 / 6")).toBeVisible();
  });

  test("the Google Wallet endpoint is closed while the Wallet is off", async ({ request }) => {
    const response = await request.get("/api/wallet/google?token=anything-at-all", {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(404);
  });
});
