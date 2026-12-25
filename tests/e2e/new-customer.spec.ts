/**
 * Registering a customer at the counter.
 *
 * Scoped to the tablet project: this screen is two columns on a counter tablet, and the manager
 * screens are already scoped the same way (a tall min-h-dvh makes the emulated window taller
 * than a phone viewport).
 */

import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "tablet",
    "The counter screen is a tablet layout; running it once there is enough.",
  );
});

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

/**
 * Ofcom reserves 07700 900000-900999 for drama and testing: no real phone can receive these.
 * A fresh one each time, because a repeat mobile is recognised as the same customer coming back,
 * which is correct behaviour but not what these tests are checking.
 */
function testMobile() {
  return `07700 900${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
}

test.describe("registering a customer at the counter", () => {

  test("staff type the details, the customer agrees, and a card comes back", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/new-customer");

    const name = `Demo Counter ${Date.now()}`;
    await page.getByLabel("Their name").fill(name);
    await page.getByLabel("Their mobile").fill(testMobile());

    // Until the customer agrees, there is nothing staff can press.
    const make = page.getByRole("button", { name: /Make the card/ });
    await expect(make).toBeDisabled();

    await page.getByRole("checkbox").check();
    await expect(make).toBeEnabled();
    await make.click();

    await expect(page.getByRole("status")).toContainText(/Card created/i);
    await expect(page.getByText(name)).toBeVisible();
    // The code the customer scans, and the code they can keep if they have no phone.
    await expect(page.getByRole("img", { name: /QR code for card/ })).toBeVisible();
    await expect(page.getByText(/^[A-Z]{3}-\d{4}$/).first()).toBeVisible();
  });

  test("a mistyped mobile is refused, and says so", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/new-customer");

    await page.getByLabel("Their name").fill("Demo Typo");
    await page.getByLabel("Their mobile").fill("12345");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: /Make the card/ }).click();

    // Not getByRole("alert"): Next's route announcer is one too.
    await expect(page.getByText(/UK mobile number/i)).toBeVisible();
  });

  test("the QR image is refused to someone who is not signed in", async ({ page, request }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/new-customer");
    await page.getByLabel("Their name").fill(`Demo Guard ${Date.now()}`);
    await page.getByLabel("Their mobile").fill(testMobile());
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: /Make the card/ }).click();
    await expect(page.getByRole("status")).toBeVisible();

    const src = await page.getByRole("img", { name: /QR code for card/ }).getAttribute("src");
    expect(src).toBeTruthy();

    // `request` carries no dashboard session: the card address must not be handed out.
    const response = await request.get(src!, { maxRedirects: 0 });
    expect(response.status()).toBe(401);
  });
});
