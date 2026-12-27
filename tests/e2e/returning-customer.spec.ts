/**
 * Somebody who collected on last year's card and has come back.
 *
 * The journey this whole product exists for, and the one that broke the moment a venue could
 * run a second card. The check-in page used to tell them "we do not recognise this phone" —
 * false, and exactly the wrong thing to say to a loyal customer — and their own card page said
 * nothing at all, leaving them holding a dead card with no way to the live one.
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "tablet", "A customer journey, on a phone.");
});

function mobile() {
  return `07700 9${String(Math.floor(Math.random() * 100000)).padStart(5, "0")}`;
}

/**
 * A tenant of this test's own.
 *
 * An earlier version of this spec wound up the SEEDED venue's campaign to make it change
 * cards, which left every other spec looking at a venue between campaigns. A journey that
 * rewrites shared state is not a journey test, it is a trap for whatever runs next.
 */
async function freshTenant(page: Page): Promise<{ venueSlug: string }> {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `demo.loyal.${stamp}@example.invalid`;

  await page.goto("/signup");
  await page.getByLabel("Business name").fill(`Loyal Test ${stamp}`);
  await page.getByLabel("First venue").fill(`Loyal Venue ${stamp}`);
  await page.getByLabel("Your name").fill("Demo Owner");
  await page.getByLabel("Your email").fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Create|Start|Sign up/i }).first().click();
  await page.waitForURL(/\/dashboard/, { timeout: 30000 });

  // The venue's own address, read from the Tags screen rather than guessed from the name.
  await page.goto("/dashboard/tags");
  const joinUrl = (await page.getByText(/\/join\//).first().innerText()).trim();
  const venueSlug = new URL(joinUrl).pathname.split("/").pop()!;
  return { venueSlug };
}

test.describe("a customer coming back after the card changed", () => {
  test("is welcomed back and offered the new card", async ({ page, browser }) => {
    // A separate context, because the manager's tablet and the customer's phone are two
    // devices. Sharing one meant the customer's card cookie and the staff session mingled.
    const tablet = await browser.newContext();
    const admin = await tablet.newPage();
    // Signing up already signs the manager in, so there is no second sign-in to do.
    const { venueSlug } = await freshTenant(admin);

    // Register on today's card, which leaves the cookie a real customer would carry.
    await page.goto(`/join/${venueSlug}`);
    await page.getByRole("textbox", { name: "Full name" }).fill("Demo Loyal");
    await page.getByRole("textbox", { name: "Mobile number" }).fill(mobile());
    await page.getByRole("checkbox", { name: /I agree/i }).check();
    await page.getByRole("button", { name: /Get my card/i }).click();
    await page.waitForURL(/\/card\//);
    const cardUrl = page.url();

    // The venue moves on: today's card is wound up and a new one starts.
    await admin.goto("/dashboard/campaign");
    // Both dates into the past: a fresh venue's card starts today, so it cannot be ended
    // before it began.
    await admin.getByLabel("Starts").first().fill("2026-01-01T09:00");
    await admin.getByLabel("Ends").first().fill("2026-06-01T09:00");
    await admin.getByRole("button", { name: /Save/ }).first().click();
    await expect(admin.getByRole("status").first()).not.toContainText(/must come after/i);

    await admin.getByRole("button", { name: "Start the next card" }).click();
    const form = admin.locator("form").filter({ hasText: "The next card" });
    await form.getByLabel("Name", { exact: true }).fill("The new card");
    await form.getByLabel("Starts").fill("2026-06-02T09:00");
    await form.getByLabel("Ends").fill("2099-01-01T00:00");
    await form.getByRole("button", { name: /Set it up/ }).click();
    // Scoped to this form: the edit form above has a status of its own.
    await expect(form.getByRole("status")).toContainText(/is set up/i);

    // They come back and tap the tag. Their phone IS recognised.
    await page.goto(`/checkin/${venueSlug}`);
    await expect(page.getByText(/Welcome back/i)).toBeVisible();
    await expect(page.getByText(/we do not recognise this phone/i)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Start the new card" })).toBeVisible();

    // And their saved card link offers the way across too.
    await page.goto(cardUrl);
    await expect(page.getByRole("link", { name: "Start the new card" })).toBeVisible();
    // Their old stamps are still theirs to see.
    await expect(page.getByText("Demo Loyal")).toBeVisible();

    await tablet.close();
  });

  test("a stranger's phone is still told plainly that it is not known", async ({ page }) => {
    // The fix must not make the app claim to recognise everybody. Its own venue, so the
    // previous test cannot decide what this one sees.
    const { venueSlug } = await freshTenant(page);
    await page.context().clearCookies();
    await page.goto(`/checkin/${venueSlug}`);
    await expect(page.getByText(/we do not recognise this phone/i)).toBeVisible();
  });
});
