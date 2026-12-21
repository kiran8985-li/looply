/**
 * A prospect signing their own business up, and seeing their own name on the card rather than
 * anyone else's.
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "tablet",
    "Sign-up is a long form, checked on the tablet; the phone projects cover the customer pages.",
  );
});

function unique(): string {
  return `${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

async function signUp(page: Page, businessName: string, venueName: string) {
  await page.goto("/signup");
  await page.getByRole("textbox", { name: "Business name" }).fill(businessName);
  await page.getByRole("textbox", { name: "First venue" }).fill(venueName);
  await page.getByRole("textbox", { name: "Your name" }).fill("Demo Owner");
  await page.getByRole("textbox", { name: "Your email" }).fill(`owner-${unique()}@example.invalid`);
  await page.getByRole("checkbox", { name: /names and mobile numbers/i }).check();
  const button = page.getByRole("button", { name: /Create my loyalty card/i });
  await button.scrollIntoViewIfNeeded();
  await button.click();
}

test.describe("self-serve sign-up", () => {
  test("the landing page offers a way in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/stamp card/i);
    await expect(page.getByRole("link", { name: /Start your loyalty card/i })).toBeVisible();
  });

  test("a business signs itself up and lands in its own dashboard", async ({ page }) => {
    const business = `Crown Test ${unique()}`;
    await signUp(page, business, `Street ${unique()}`);

    await page.waitForURL(/\/dashboard/);
    // Their own name in the header, not the seeded tenant's.
    await expect(page.locator("header")).toContainText(business);
    await expect(page.locator("header")).not.toContainText("MERKUR");
    // A manager, so they can see every tab.
    await expect(page.getByRole("link", { name: "Campaign" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Export" })).toBeVisible();
  });

  test("their card carries their name and their own stamps, with nobody else's customers", async ({
    page,
  }) => {
    const business = `Anchor Test ${unique()}`;
    const venue = `Quay ${unique()}`;
    await signUp(page, business, venue);
    await page.waitForURL(/\/dashboard/);

    // A brand new tenant starts empty — no other business's customers leak in.
    await page.goto("/dashboard/customers");
    await expect(page.getByText(/No customers yet/i)).toBeVisible();

    // Their join page wears their name.
    const slug = venue.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    await page.goto(`/join/${slug}`);
    // The name appears in the header and again in the consent wording; both are theirs.
    await expect(page.getByText(business).first()).toBeVisible();
    await expect(page.getByText("MERKUR")).toHaveCount(0);
  });

  test("the same email cannot sign up twice", async ({ page }) => {
    const email = `twice-${unique()}@example.invalid`;
    for (const attempt of [1, 2]) {
      await page.goto("/signup");
      await page.getByRole("textbox", { name: "Business name" }).fill(`Twice ${unique()}`);
      await page.getByRole("textbox", { name: "First venue" }).fill(`Place ${unique()}`);
      await page.getByRole("textbox", { name: "Your name" }).fill("Demo Owner");
      await page.getByRole("textbox", { name: "Your email" }).fill(email);
      await page.getByRole("checkbox", { name: /names and mobile numbers/i }).check();
      const button = page.getByRole("button", { name: /Create my loyalty card/i });
      await button.scrollIntoViewIfNeeded();
      await button.click();

      if (attempt === 1) {
        await page.waitForURL(/\/dashboard/);
        await page.getByRole("button", { name: "Sign out" }).click();
        await page.waitForURL(/sign-in/);
      } else {
        // Next.js adds its own role="alert" route announcer, so match the message itself.
        await expect(page.getByText(/already an account/i)).toBeVisible();
      }
    }
  });

  test("the form refuses an incomplete sign-up", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("textbox", { name: "Business name" }).fill("X");
    await page.getByRole("textbox", { name: "First venue" }).fill("Somewhere");
    await page.getByRole("textbox", { name: "Your name" }).fill("Demo Owner");
    await page.getByRole("textbox", { name: "Your email" }).fill("not-an-email");
    await page.getByRole("checkbox", { name: /names and mobile numbers/i }).check();
    const button = page.getByRole("button", { name: /Create my loyalty card/i });
    await button.scrollIntoViewIfNeeded();
    await button.click();

    await expect(page.getByText(/working email address|business name/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
  });
});
