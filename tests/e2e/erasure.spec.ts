/**
 * Erasing a customer, from the Customers screen.
 *
 * The journey a manager actually walks when someone asks to be forgotten, plus the two things
 * that must not happen: a staff member doing it, and a mis-tap doing it.
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "tablet", "A manager screen, used on the tablet.");
});

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

const MANAGER = "demo.pat@example.invalid";
const STAFF = "demo.robin@example.invalid";

function testMobile() {
  return `07700 900${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
}

/** A customer of our own to erase, so no other spec's data is destroyed. */
async function makeCustomer(page: Page, name: string) {
  await page.goto("/dashboard/new-customer");
  await page.getByLabel("Their name").fill(name);
  await page.getByLabel("Their mobile").fill(testMobile());
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Make the card/ }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const code = await page.locator("p.font-mono").first().textContent();
  return (code ?? "").trim();
}

test.describe("erasing a customer", () => {
  test("a manager erases someone, and the stamps stay behind", async ({ page }) => {
    await signIn(page, MANAGER);
    const name = `Demo Forget ${Date.now()}`;
    const code = await makeCustomer(page, name);

    await page.goto(`/dashboard/customers?q=${encodeURIComponent(code)}`);
    await expect(page.getByText(name)).toBeVisible();
    await page.getByRole("button", { name: "Erase this customer" }).click();

    // The warning says what happens, and it is not softened.
    await expect(page.getByText(/cannot be undone/i)).toBeVisible();

    // Erase stays out of reach until the code is typed.
    const go = page.getByRole("button", { name: /Erase for ever/ });
    await expect(go).toBeDisabled();
    await page.getByLabel(`Type ${code} to confirm`).fill(code);
    await expect(go).toBeEnabled();
    await go.click();

    await expect(page.getByRole("status").first()).toContainText(/has been erased/i);

    // The person is gone from the list; the card and its code are not.
    await page.goto(`/dashboard/customers?q=${encodeURIComponent(code)}`);
    await expect(page.getByText(name)).toHaveCount(0);
    await expect(page.getByText("Erased customer")).toBeVisible();
    await expect(page.getByText(code)).toBeVisible();
  });

  test("the link on their phone stops working", async ({ page }) => {
    // The strongest claim erasure makes. The token is the card's authorisation, so if the old
    // address still served the card, nothing would really have been taken back.
    await signIn(page, MANAGER);
    const code = await makeCustomer(page, `Demo Link ${Date.now()}`);

    await page.goto(`/dashboard/customers?q=${encodeURIComponent(code)}`);
    const href = await page.getByRole("link", { name: "View card" }).first().getAttribute("href");
    expect(href).toBeTruthy();

    // It works right now.
    const before = await page.request.get(href!, { maxRedirects: 0 });
    expect(before.status()).toBe(200);

    await page.getByRole("button", { name: "Erase this customer" }).click();
    await page.getByLabel(`Type ${code} to confirm`).fill(code);
    await page.getByRole("button", { name: /Erase for ever/ }).click();
    await expect(page.getByRole("status").first()).toContainText(/has been erased/i);

    // And now it does not.
    const after = await page.request.get(href!, { maxRedirects: 0 });
    expect(after.status()).toBe(404);
  });

  test("the typed code has to match, or nothing happens", async ({ page }) => {
    await signIn(page, MANAGER);
    const name = `Demo Mistype ${Date.now()}`;
    const code = await makeCustomer(page, name);

    await page.goto(`/dashboard/customers?q=${encodeURIComponent(code)}`);
    await page.getByRole("button", { name: "Erase this customer" }).click();
    await page.getByLabel(`Type ${code} to confirm`).fill("WRONG-9999");
    await expect(page.getByRole("button", { name: /Erase for ever/ })).toBeDisabled();

    // Still here afterwards.
    await page.goto(`/dashboard/customers?q=${encodeURIComponent(code)}`);
    await expect(page.getByText(name)).toBeVisible();
  });

  test("a staff member is not offered it at all", async ({ page }) => {
    await signIn(page, STAFF);
    await page.goto("/dashboard/customers");
    await expect(page.getByRole("button", { name: "Erase this customer" })).toHaveCount(0);
  });
});
