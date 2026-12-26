/**
 * The two tags a venue prints and sticks on the counter.
 *
 * Without these a venue cannot open: every customer journey starts by scanning one of them.
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "tablet", "A dashboard screen, used on the tablet.");
});

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

test.describe("printable tags", () => {
  test("shows a code and an address for both tags", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/tags");

    await expect(page.getByRole("heading", { name: "New here?" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Been before?" })).toBeVisible();

    // The addresses, written out for anyone writing them to an NFC tag.
    await expect(page.getByText(/\/join\/demo$/)).toBeVisible();
    await expect(page.getByText(/\/checkin\/demo$/)).toBeVisible();

    // Two QR codes, rendered into the page rather than fetched.
    await expect(page.locator("section svg")).toHaveCount(2);
  });

  test("the addresses on the tags actually work", async ({ page }) => {
    // The whole point of the screen: print these and a customer can use them.
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/tags");

    const join = (await page.getByText(/\/join\/demo$/).innerText()).trim();
    const checkin = (await page.getByText(/\/checkin\/demo$/).innerText()).trim();

    for (const address of [join, checkin]) {
      const response = await page.request.get(address, { maxRedirects: 0 });
      expect(response.status(), `${address} should be reachable`).toBeLessThan(400);
    }
  });

  test("a staff member can reprint a torn tag", async ({ page }) => {
    // Not manager-only: these addresses are public by design, and the person who notices a
    // tag has come off the counter is whoever is standing at it.
    await signIn(page, "demo.robin@example.invalid");
    await page.goto("/dashboard/tags");
    await expect(page.getByRole("heading", { name: "New here?" })).toBeVisible();
  });

  test("prints as two sheets, one poster each", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "PDF rendering is a Chromium feature.");
    // The first attempt printed three sheets: a full-height poster spilling onto a blank page,
    // and a page break after the last poster producing another. Worth pinning.
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/tags");
    const pdf = await page.pdf({ format: "A4", printBackground: true });
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    expect(pages).toBe(2);
  });

  test("the dashboard chrome is hidden when printing", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/tags");

    await page.emulateMedia({ media: "print" });
    await expect(page.locator("header").first()).toBeHidden();
    await expect(page.getByRole("button", { name: "Print both" })).toBeHidden();
    // What stays is the poster itself.
    await expect(page.getByRole("heading", { name: "New here?" })).toBeVisible();
  });
});
