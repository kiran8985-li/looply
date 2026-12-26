/**
 * The platform overview.
 *
 * This is the one screen that crosses the tenant boundary rule 12 exists to protect, so what is
 * worth testing is not that it renders — it is who cannot reach it, and what it refuses to show.
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "tablet", "Checked once.");
});

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

test.describe("the platform overview", () => {
  test("a stranger is told the page does not exist", async ({ request }) => {
    // Not "forbidden": there is no reason to confirm to anyone that this address is real.
    const response = await request.get("/admin", { maxRedirects: 0 });
    expect(response.status()).toBe(404);
  });

  test("a venue's manager cannot reach it", async ({ page }) => {
    // The important one. A manager runs their own business and can add staff and change roles;
    // none of that may ever become a route to another business's data.
    await signIn(page, "demo.pat@example.invalid");
    const response = await page.goto("/admin");
    expect(response?.status()).toBe(404);
  });

  test("a staff member cannot reach it either", async ({ page }) => {
    await signIn(page, "demo.robin@example.invalid");
    const response = await page.goto("/admin");
    expect(response?.status()).toBe(404);
  });

  test("the configured admin sees every business", async ({ page }) => {
    await signIn(page, "demo.morgan@example.invalid");
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Platform" })).toBeVisible();
    // More than one tenant: the whole point is seeing across them.
    await expect(page.getByRole("listitem")).not.toHaveCount(0);
    await expect(page.getByText("Businesses")).toBeVisible();
  });

  test("shows no customer name, mobile or card code anywhere on it", async ({ page }) => {
    // The line this screen must not cross. An operator does not need to read a café's customer
    // list to run the platform, and that café's customers never agreed to it.
    await signIn(page, "demo.morgan@example.invalid");
    await page.goto("/admin");
    const body = await page.locator("main").innerText();

    expect(body, "a seeded customer's name").not.toMatch(/Demo (Asha|Full|Collecting|Searchable)/);
    expect(body, "a mobile number").not.toMatch(/\+?44\d{9,}|07\d{9}/);
    expect(body, "a card code").not.toMatch(/\b[A-Z]{3}-\d{4}\b/);
    expect(body, "a card token").not.toMatch(/\/card\//);
  });

  test("finds one business among many, without changing the totals", async ({ page }) => {
    // Narrowing the list must not change how many businesses need a word: the number at the
    // top describes the platform, not the search.
    await signIn(page, "demo.morgan@example.invalid");
    await page.goto("/admin");
    const before = await page.getByText("Need a word").locator("..").innerText();

    await page.getByLabel("Find a business").fill("Demo Leisure");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText(/businesses match/)).toBeVisible();
    expect(await page.getByText("Need a word").locator("..").innerText()).toBe(before);
  });

  test("says so plainly when a search matches nothing", async ({ page }) => {
    await signIn(page, "demo.morgan@example.invalid");
    await page.goto("/admin?q=nosuchbusinessanywhere");
    await expect(page.getByText(/Nothing matches/)).toBeVisible();
  });

  test("an admin who is also a manager still sees only their own venue's dashboard", async ({
    page,
  }) => {
    // Being a platform admin does not widen what the ordinary screens show.
    await signIn(page, "demo.morgan@example.invalid");
    await page.goto("/dashboard/customers");
    const body = await page.locator("main").innerText();
    expect(body).not.toMatch(/Demo Searchable/);
  });
});
