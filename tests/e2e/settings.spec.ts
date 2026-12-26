/**
 * A tenant's own look, from the Look screen through to the card a customer carries.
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

test.describe("how a venue looks", () => {
  test("a manager changes the colours and the card follows", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/settings");

    await page.getByLabel("Main colour", { exact: true }).fill("#2d5016");
    await page.getByLabel("Highlight colour", { exact: true }).fill("#e8c547");
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByRole("status")).toContainText(/Saved/i);

    // The dashboard shell itself, not just the preview.
    await page.goto("/dashboard");
    const header = page.locator("header").first();
    await expect(header).toHaveCSS("background-color", "rgb(45, 80, 22)");

    // And a customer's card, which is the point of the exercise.
    await page.goto("/dashboard/customers");
    const href = await page.getByRole("link", { name: "View card" }).first().getAttribute("href");
    await page.goto(href!);
    await expect(page.locator("section").first()).toHaveCSS(
      "background-color",
      "rgb(45, 80, 22)",
    );

    // Put it back, so the next spec starts where it expected to.
    await page.goto("/dashboard/settings");
    await page.getByLabel("Main colour", { exact: true }).fill("#1c2a4a");
    await page.getByLabel("Highlight colour", { exact: true }).fill("#f5b000");
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByRole("status")).toContainText(/Saved/i);
  });

  test("a colour that is hard to read on is flagged but still allowed", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/settings");
    // An ordinary mid blue: neither black nor white text clears AA on it.
    await page.getByLabel("Main colour", { exact: true }).fill("#3a7fb4");
    await expect(page.getByText(/under the 4\.5:1/i).first()).toBeVisible();
    // Flagged, not blocked. It is their brand.
    await expect(page.getByRole("button", { name: /^Save$/ })).toBeEnabled();
  });

  test("a bad logo address is refused with a reason", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/settings");
    await page.getByLabel("Logo address").fill("http://cdn.example/logo.png");
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByRole("status")).toContainText(/https:\/\//);
  });

  test("a manager sets the venue's time zone and country", async ({ page }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/settings");

    await page.getByLabel("Time zone").fill("Europe/Dublin");
    await page.getByLabel("Country", { exact: true }).fill("IE");
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByRole("status")).toContainText(/Saved/i);

    await page.reload();
    await expect(page.getByLabel("Time zone")).toHaveValue("Europe/Dublin");
    await expect(page.getByLabel("Country", { exact: true })).toHaveValue("IE");

    // Back, so the rest of the suite counts days in London as it expects to.
    await page.getByLabel("Time zone").fill("Europe/London");
    await page.getByLabel("Country", { exact: true }).fill("GB");
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByRole("status")).toContainText(/Saved/i);
  });

  test("a time zone that does not exist is refused, and says what one looks like", async ({
    page,
  }) => {
    await signIn(page, MANAGER);
    await page.goto("/dashboard/settings");
    await page.getByLabel("Time zone").fill("Mars/Olympus");
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByRole("status")).toContainText(/Europe\/London/);
  });

  test("staff cannot reach the screen at all", async ({ page }) => {
    await signIn(page, STAFF);
    await page.goto("/dashboard/settings");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
  });
});
