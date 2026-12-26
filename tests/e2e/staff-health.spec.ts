/**
 * Managing the team, and the system check. Both are manager-only tablet screens.
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "tablet",
    "Manager screens: checked on the tablet they are used on.",
  );
});

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

const MANAGER = "demo.pat@example.invalid";
const STAFF = "demo.robin@example.invalid";
/** MERKUR has exactly one manager, which is what the last-manager rule needs to be tested. */
const ONLY_MANAGER = "demo.morgan@example.invalid";

function uniqueEmail(): string {
  return `added-${Date.now()}${Math.floor(Math.random() * 1000)}@example.invalid`;
}

test.describe("staff accounts", () => {
  test("a manager adds someone, who can then sign in", async ({ page }) => {
    const email = uniqueEmail();
    await signIn(page, MANAGER);
    await page.goto("/dashboard/staff");

    await page.getByRole("textbox", { name: "Name" }).fill("Demo Newcomer");
    await page.getByRole("textbox", { name: "Email" }).fill(email);
    const add = page.getByRole("button", { name: /Add to the team/i });
    await add.scrollIntoViewIfNeeded();
    await add.click();
    await expect(page.getByRole("status")).toContainText(/can now sign in/i);

    // The new person really can get in, and sees only a staff member's tabs.
    await page.getByRole("button", { name: "Sign out" }).click();
    await signIn(page, email);
    await expect(page.getByRole("link", { name: "Staff" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Today" })).toBeVisible();
  });

  test("the last manager cannot be demoted or removed", async ({ page }) => {
    // Signed in at the tenant that has exactly one manager; the demo tenant has two, and a
    // second manager is precisely what makes demoting the first one allowed.
    await signIn(page, ONLY_MANAGER);
    await page.goto("/dashboard/staff");

    const mine = page.locator("li").filter({ hasText: "Demo Morgan" });
    // Removing yourself is never offered.
    await expect(mine.getByRole("button", { name: "Remove" })).toHaveCount(0);

    // Demoting the only manager is refused.
    await mine.getByLabel(/Role for Demo Morgan/i).selectOption("staff");
    await mine.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toContainText(/only manager/i);

    // Nothing changed: they are still a manager.
    await page.reload();
    await expect(page.locator("li").filter({ hasText: "Demo Morgan" })).toContainText("manager", {
      ignoreCase: true,
    });
  });

  test("a manager can be demoted where another manager remains", async ({ page }) => {
    // Operates on someone this test creates, never on a seeded account: a run that fails
    // half way through must not leave the shared demo tenant without its manager.
    const email = uniqueEmail();
    await signIn(page, MANAGER);
    await page.goto("/dashboard/staff");

    await page.getByRole("textbox", { name: "Name" }).fill("Demo Second");
    await page.getByRole("textbox", { name: "Email" }).fill(email);
    await page.getByLabel("Role", { exact: true }).selectOption("manager");
    const add = page.getByRole("button", { name: /Add to the team/i });
    await add.scrollIntoViewIfNeeded();
    await add.click();
    await expect(page.getByRole("status")).toContainText(/can now sign in/i);

    // With two managers, demoting one is allowed.
    const second = page.locator("li").filter({ hasText: "Demo Second" }).first();
    await second.getByLabel(/Role for Demo Second/i).selectOption("staff");
    await second.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toContainText(/Role updated/i);

    // Tidy up after itself.
    await page.locator("li").filter({ hasText: "Demo Second" }).first()
      .getByRole("button", { name: "Remove" }).click();
    await expect(page.getByRole("status")).toContainText(/can no longer sign in/i);
  });

  test("a staff member cannot reach the staff screen", async ({ page }) => {
    await signIn(page, STAFF);
    await expect(page.getByRole("link", { name: "Staff" })).toHaveCount(0);
    await page.goto("/dashboard/staff");
    await expect(page.getByText(/Only a manager can see who works here/i)).toBeVisible();
  });

  test("an email already in use is refused", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/staff");
    await page.getByRole("textbox", { name: "Name" }).fill("Demo Clash");
    await page.getByRole("textbox", { name: "Email" }).fill(STAFF);
    const add = page.getByRole("button", { name: /Add to the team/i });
    await add.scrollIntoViewIfNeeded();
    await add.click();
    await expect(page.getByRole("status")).toContainText(/already has an account/i);
  });
});

test.describe("system check", () => {
  test("reports what is on, and never prints a secret", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/health");

    await expect(page.getByRole("heading", { name: /System check/i })).toBeVisible();
    // Exact: these are row labels, and the explanations underneath mention the same words.
    await expect(page.getByText("Database", { exact: true })).toBeVisible();
    await expect(page.getByText("Google Wallet", { exact: true })).toBeVisible();
    await expect(page.getByText("Rate limits", { exact: true })).toBeVisible();
    // Shared counting, because this deployment has a database. The alternative wording is the
    // one that matters, so it is named here: it means the limit barely holds.
    await expect(page.getByText(/every instance shares one window/i)).toBeVisible();

    // The whole point: safe to screenshot. Nothing that looks like a credential.
    const body = await page.locator("main").innerText();
    expect(body).not.toMatch(/postgres(ql)?:\/\//i);
    expect(body).not.toMatch(/BEGIN [A-Z ]*PRIVATE KEY/);
    expect(body).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/); // a JWT or base64 key
    // The word "password" appears in the page's own explanation ("no password"); what must not
    // appear is a value assigned to one.
    expect(body).not.toMatch(/(password|secret|api[_-]?key|token)\s*[=:]\s*\S/i);
  });

  test("a staff member cannot reach it", async ({ page }) => {
    await signIn(page, STAFF);
    await page.goto("/dashboard/health");
    await expect(page.getByText(/Only a manager can see the system check/i)).toBeVisible();
  });
});

test.describe("the outbox drain endpoint", () => {
  test("is off, not open, when no CRON_SECRET is set", async ({ request }) => {
    // The dev server runs without one, so the route must refuse rather than do work for anyone
    // who finds the address.
    const response = await request.post("/api/outbox/drain", { maxRedirects: 0 });
    expect(response.status()).toBe(404);
  });

  test("refuses a wrong secret", async ({ request }) => {
    const response = await request.post("/api/outbox/drain", {
      headers: { authorization: "Bearer not-the-secret" },
      maxRedirects: 0,
    });
    // 404 while unconfigured, 401 once it is; either way it does no work.
    expect([401, 404]).toContain(response.status());
  });

  test("will not do work for a GET without the secret either", async ({ request }) => {
    // Vercel's scheduler uses GET, so the method is allowed — the secret still is not optional.
    const response = await request.get("/api/outbox/drain", { maxRedirects: 0 });
    expect([401, 404]).toContain(response.status());
  });
});
