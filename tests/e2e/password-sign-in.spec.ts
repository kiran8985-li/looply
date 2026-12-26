/**
 * The password sign-in surfaces, on a deployment that has no Supabase keys.
 *
 * The real flow needs the owner's keys, so what is checked here is everything that must behave
 * WITHOUT them: the pages exist, they refuse rather than pretend, and — the part that matters —
 * a link that would send someone off this site does not.
 */

import { expect, test } from "@playwright/test";

test.describe("password sign-in, with no keys configured", () => {
  test("the sign-in page does not offer a reset it cannot do", async ({ page }) => {
    await page.goto("/sign-in");
    // Demo sign-in has no passwords, so there is nothing to forget.
    await expect(page.getByRole("link", { name: /Forgotten your password/ })).toHaveCount(0);
  });

  test("the forgotten-password page says plainly that there is nothing to reset", async ({
    page,
  }) => {
    await page.goto("/forgot-password");
    await expect(page.getByText(/does not use passwords yet/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Back to sign in/ })).toBeVisible();
  });

  test("set-password sends you back rather than showing an empty form", async ({ page }) => {
    await page.goto("/set-password");
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("the callback refuses to forward to another site", async ({ page }) => {
    // The open-redirect guard, exercised through the real route. Without the keys it lands on
    // sign-in, but the test that matters is that it never lands on evil.example.
    const response = await page.goto("/auth/callback?next=//evil.example/steal");
    expect(response?.status()).toBeLessThan(400);
    expect(new URL(page.url()).hostname).not.toBe("evil.example");
  });

  test("the callback refuses an absolute URL too", async ({ page }) => {
    await page.goto("/auth/callback?next=https://evil.example/steal");
    expect(new URL(page.url()).hostname).not.toBe("evil.example");
  });

  test("a link with no code is sent back, not left blank", async ({ page }) => {
    await page.goto("/auth/callback");
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("the setup QR endpoint is shut to anyone not signed in", async ({ request }) => {
    // The link it draws is a credential, so this must never be an open renderer.
    const response = await request.get(
      "/api/setup-qr?link=https%3A%2F%2Fexample.invalid%2Fwhatever",
      { maxRedirects: 0 },
    );
    expect(response.status()).toBe(401);
  });

  test("the staff screen offers no password link when passwords are off", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("textbox", { name: "Email" }).fill("demo.pat@example.invalid");
    await page.getByRole("button", { name: /^Sign in$/ }).click();
    await page.waitForURL(/\/dashboard$/);
    await page.goto("/dashboard/staff");
    await expect(page.getByRole("button", { name: "Password link" })).toHaveCount(0);
  });
});
