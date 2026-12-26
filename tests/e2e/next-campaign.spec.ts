/**
 * Starting the next card.
 *
 * Before this existed a venue's card had an end date and no successor: when it finished, every
 * customer saw "this card has finished" for ever and nobody could run another.
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "tablet", "A manager screen, used on the tablet.");
});

/**
 * A window no earlier run has used. The overlap rule is real and shared across runs, so a
 * fixed pair of dates passes once and is then refused by the campaign the last run created.
 */
function freeYear() {
  return 2040 + (Date.now() % 400);
}

/** The second form on the page. The one above it edits today's card and shares field names. */
function nextForm(page: Page) {
  return page.locator("form").filter({ hasText: "The next card" });
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

const MANAGER = "demo.pat@example.invalid";
const STAFF = "demo.robin@example.invalid";

test.describe("the next card", () => {
  test("a manager sets one up, and it does not disturb the one running", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/campaign");

    const runningName = await page.getByLabel("Campaign name").inputValue();

    await page.getByRole("button", { name: "Start the next card" }).click();
    const name = `Next card ${Date.now()}`;
    const form = nextForm(page);
    await form.getByLabel("Name", { exact: true }).fill(name);
    const year = freeYear();
    await form.getByLabel("Starts").fill(`${year}-01-01T09:00`);
    await form.getByLabel("Ends").fill(`${year}-06-01T09:00`);
    await form.getByRole("button", { name: /Set it up/ }).click();

    await expect(page.getByRole("status").first()).toContainText(/is set up/i);

    // The counter still belongs to today's card: a campaign scheduled for 2028 must not take
    // over the moment it is saved.
    await page.reload();
    await expect(page.getByLabel("Campaign name")).toHaveValue(runningName);
  });

  test("an overlapping card is refused, and says what it clashes with", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/campaign");
    await page.getByRole("button", { name: "Start the next card" }).click();

    const form = nextForm(page);
    await form.getByLabel("Name", { exact: true }).fill("Clashing card");
    // Inside the running campaign's dates.
    await form.getByLabel("Starts").fill("2026-12-01T09:00");
    await form.getByLabel("Ends").fill("2027-01-01T09:00");
    await form.getByRole("button", { name: /Set it up/ }).click();

    await expect(form.getByRole("alert")).toContainText(/overlaps/i);
  });

  test("an end before the start is refused", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/campaign");
    await page.getByRole("button", { name: "Start the next card" }).click();
    const form = nextForm(page);
    await form.getByLabel("Name", { exact: true }).fill("Backwards card");
    const year = freeYear();
    await form.getByLabel("Starts").fill(`${year}-06-01T09:00`);
    await form.getByLabel("Ends").fill(`${year}-01-01T09:00`);
    await form.getByRole("button", { name: /Set it up/ }).click();
    await expect(form.getByRole("alert")).toContainText(/after the start/i);
  });

  test("a staff member is not offered it", async ({ page }) => {
    await signIn(page, STAFF);
    await page.goto("/dashboard/campaign");
    await expect(page.getByRole("button", { name: "Start the next card" })).toHaveCount(0);
  });
});
