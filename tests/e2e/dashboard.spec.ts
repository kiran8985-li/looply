/**
 * The staff journey: sign in, see a pending check-in, approve it, see the stamp land on the
 * customer's card, and the audit trail on Activity.
 */

import { expect, test, type Page } from "@playwright/test";

function uniqueMobile(): string {
  const n = Math.floor(Math.random() * 90000) + 10000;
  return `07700 9${n}`;
}

async function register(page: Page, name: string): Promise<{ cardUrl: string; code: string }> {
  await page.goto("/join/demo");
  await page.getByRole("textbox", { name: "Full name" }).fill(name);
  await page.getByRole("textbox", { name: "Mobile number" }).fill(uniqueMobile());
  await page.getByRole("checkbox", { name: /I agree/i }).check();
  await page.getByRole("button", { name: /Get my card/i }).click();
  await page.waitForURL(/\/card\//);
  const code = (await page.getByText(/DEM-\d{4}/).first().innerText()).match(/DEM-\d{4}/)?.[0] ?? "";
  return { cardUrl: page.url(), code };
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

test.describe("staff dashboard", () => {
  test("signing in is required", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/sign-in/);
    await expect(page.getByRole("heading", { name: /Staff sign-in/i })).toBeVisible();
    // The page must not show who works where: it has no tenant yet, so a staff list would be
    // every business's people on one screen.
    await expect(page.getByRole("button", { name: /Demo Robin|Demo Pat/ })).toHaveCount(0);
  });

  test("a staff member approves a check-in and the stamp lands on the card", async ({ page }) => {
    const { cardUrl, code } = await register(page, "Demo Approve");

    await signIn(page, "demo.robin@example.invalid");
    await expect(page.getByRole("heading", { name: /Waiting for approval/i })).toBeVisible();

    const row = page.locator("li").filter({ hasText: code });
    await expect(row).toBeVisible();
    await row.getByRole("checkbox", { name: /ID checked/i }).check();
    await row.getByRole("button", { name: "Approve" }).click();

    await expect(page.getByRole("status").first()).toContainText(/stamp 1 of 6 added/i);

    await page.goto(cardUrl);
    await expect(page.getByText("1 / 6")).toBeVisible();
  });

  test("the same card cannot take a second stamp on one day", async ({ page }) => {
    const { code } = await register(page, "Demo Twice Today");

    await signIn(page, "demo.robin@example.invalid");
    const row = page.locator("li").filter({ hasText: code });
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("status").first()).toContainText(/stamp 1 of 6 added/i);

    // Staff scan the same card again at the counter: the rules refuse it.
    const panel = page.getByRole("complementary");
    await panel.getByLabel("Card code").fill(code);
    await panel.getByRole("button", { name: /Add stamp/i }).click();
    await expect(panel.getByRole("status")).toContainText(/already has a stamp today/i);
  });

  test("staff scan a card code and the stamp is added in one step", async ({ page }) => {
    const { cardUrl, code } = await register(page, "Demo Scan");

    await signIn(page, "demo.robin@example.invalid");
    const panel = page.getByRole("complementary");
    await panel.getByLabel("Card code").fill(code);
    await panel.getByRole("checkbox", { name: /ID checked/i }).check();
    await panel.getByRole("button", { name: /Add stamp/i }).click();
    await expect(panel.getByRole("status")).toContainText(/stamp 1 of 6 added/i);

    await page.goto(cardUrl);
    await expect(page.getByText("1 / 6")).toBeVisible();
  });

  test("an unknown card code is refused", async ({ page }) => {
    await signIn(page, "demo.robin@example.invalid");
    const panel = page.getByRole("complementary");
    await panel.getByLabel("Card code").fill("DEM-9999");
    await panel.getByRole("button", { name: /Add stamp/i }).click();
    await expect(panel.getByRole("status")).toContainText(/No card matches/i);
  });

  test("a rejected check-in adds no stamp", async ({ page }) => {
    const { cardUrl, code } = await register(page, "Demo Reject");

    await signIn(page, "demo.robin@example.invalid");
    const row = page.locator("li").filter({ hasText: code });
    await row.getByRole("button", { name: "Reject" }).click();
    await expect(page.locator("li").filter({ hasText: code })).toHaveCount(0);

    await page.goto(cardUrl);
    await expect(page.getByText("0 / 6")).toBeVisible();
  });

  test("Customers finds a card by its code", async ({ page }) => {
    const { code } = await register(page, "Demo Searchable");

    await signIn(page, "demo.robin@example.invalid");
    await page.goto("/dashboard/customers");
    await page.getByRole("searchbox", { name: /Search customers/i }).fill(code);
    await page.getByRole("button", { name: "Search" }).click();

    await expect(page.getByText("Demo Searchable")).toBeVisible();
    await expect(page.getByText(code)).toBeVisible();
  });

  test("Activity shows who decided what, and only a manager can void", async ({ page }) => {
    const { code } = await register(page, "Demo Audited");

    await signIn(page, "demo.robin@example.invalid");
    const row = page.locator("li").filter({ hasText: code });
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("status").first()).toContainText(/stamp 1 of 6/i);

    await page.goto("/dashboard/activity");
    const entry = page.locator("li").filter({ hasText: code }).first();
    await expect(entry).toContainText("Stamp added");
    await expect(entry).toContainText("Demo Robin");
    // Demo Robin is staff, not a manager.
    await expect(entry.getByRole("button", { name: /Void stamp/i })).toHaveCount(0);

    // A manager sees the button and can void with a reason.
    await page.getByRole("button", { name: "Sign out" }).click();
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/activity");
    const managerEntry = page.locator("li").filter({ hasText: code }).first();
    await managerEntry.getByRole("button", { name: /Void stamp/i }).click();
    await managerEntry.getByRole("textbox").fill("Stamped the wrong card");
    await managerEntry.getByRole("button", { name: /Confirm void/i }).click();

    await expect(page.locator("li").filter({ hasText: code }).first()).toContainText(
      "Stamp voided",
    );
  });
});
