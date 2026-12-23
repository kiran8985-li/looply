/**
 * Handing a reward over, and the sector rule that decides whether one exists at all.
 *
 * The demo tenant is a general venue offering a free coffee; MERKUR is seeded as a betting and
 * gambling venue, whose card records visits and redeems nothing.
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "tablet",
    "Manager and counter screens: checked on the tablet they are used on.",
  );
});

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

const DEMO_MANAGER = "demo.pat@example.invalid";
const REWARD_MANAGER = "demo.rae@example.invalid";
const MERKUR_MANAGER = "demo.morgan@example.invalid";

test.describe("rewards", () => {
  test("a general venue can set what a full card earns", async ({ page }) => {
    await signIn(page, DEMO_MANAGER);
    await page.goto("/dashboard/campaign");

    const reward = page.getByRole("textbox", { name: /What a full card earns/i });
    await expect(reward).toBeVisible();
    await expect(reward).toHaveValue("A free coffee");
  });

  test("a betting venue has no reward field, and is told why", async ({ page }) => {
    await signIn(page, MERKUR_MANAGER);
    await page.goto("/dashboard/campaign");

    await expect(page.getByRole("textbox", { name: /What a full card earns/i })).toHaveCount(0);
    await expect(page.getByText(/This card redeems nothing/i)).toBeVisible();
    await expect(page.getByText(/betting or gambling venue/i)).toBeVisible();
  });

  test("a card that is still collecting is offered no reward to hand over", async ({ page }) => {
    // A customer who has just registered has no stamps, so there is nothing to give.
    const mobile = `07700 9${Math.floor(Math.random() * 90000) + 10000}`;
    await page.goto("/join/demo");
    await page.getByRole("textbox", { name: "Full name" }).fill("Demo Collecting");
    await page.getByRole("textbox", { name: "Mobile number" }).fill(mobile);
    await page.getByRole("checkbox", { name: /I agree/i }).check();
    await page.getByRole("button", { name: /Get my card/i }).click();
    await page.waitForURL(/\/card\//);

    await signIn(page, DEMO_MANAGER);
    await page.goto("/dashboard/customers?q=Demo%20Collecting");
    const row = page.locator("li").filter({ hasText: "Demo Collecting" }).first();
    await expect(row).toContainText("0 / 6");
    await expect(row.getByRole("button", { name: /^Give /i })).toHaveCount(0);
  });

  test("a full card is handed its reward, once, and starts again", async ({ page, request }) => {
    // Fill a card the way the counter does: register, then approve six times. One stamp per day
    // is enforced, so this uses the test-only helper the seed exposes for a full card.
    await signIn(page, REWARD_MANAGER);
    await page.goto("/dashboard/customers?q=Demo%20Full");

    const row = page.locator("li").filter({ hasText: "Demo Full" });
    if ((await row.count()) === 0) {
      test.skip(true, "Needs the seeded full card; run pnpm prisma db seed.");
    }

    await expect(row.getByText(/Reward waiting: A free coffee/i)).toBeVisible();
    await row.getByRole("button", { name: /Give A free coffee/i }).click();
    await expect(page.getByRole("status")).toContainText(/A free coffee given to Demo Full/i);

    // The card starts again and the button is gone: one reward per completion.
    await page.goto("/dashboard/customers?q=Demo%20Full");
    await expect(page.getByRole("button", { name: /Give A free coffee/i })).toHaveCount(0);
    await expect(page.locator("li").filter({ hasText: "Demo Full" })).toContainText("0 / 6");
    void request;
  });

  test("a card shows no reward on a betting venue's card at all", async ({ page }) => {
    // The seeded MERKUR card, viewed as a customer would.
    await signIn(page, MERKUR_MANAGER);
    await page.goto("/dashboard/customers");
    const view = page.getByRole("link", { name: /View card/i }).first();
    await expect(view).toBeVisible();
    await view.click();
    await page.waitForURL(/\/card\//);
    await expect(page.getByText(/Ask a member of staff for/i)).toHaveCount(0);
    await expect(page.getByText("Visit record only. Not a redeemable ticket.")).toBeVisible();
  });
});
