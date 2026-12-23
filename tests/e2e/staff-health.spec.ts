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
    await signIn(page, MANAGER);
    await page.goto("/dashboard/staff");

    const mine = page.locator("li").filter({ hasText: "Demo Pat" });
    // Removing yourself is never offered.
    await expect(mine.getByRole("button", { name: "Remove" })).toHaveCount(0);

    // Demoting the only manager is refused.
    await mine.getByLabel(/Role for Demo Pat/i).selectOption("staff");
    await mine.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toContainText(/only manager/i);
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
    await expect(page.getByText("Database")).toBeVisible();
    await expect(page.getByText("Google Wallet")).toBeVisible();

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
