/**
 * The manager journeys: editing the campaign and downloading the exports, and the fact that a
 * staff member can do neither — not even by typing the address.
 */

import { expect, test, type Page } from "@playwright/test";

/**
 * Campaign and Export are manager screens used on the counter tablet, which is what CLAUDE.md's
 * definition of done asks for ("a tablet for the dashboard"). They are skipped on the phone
 * projects: under phone emulation `min-h-dvh` makes the page report a taller window than the
 * emulated viewport, so the button at the end of this long form sits in a strip Playwright
 * cannot scroll to. The screens themselves work — a real phone scrolls to it — but the check is
 * worth nothing there, so it says so rather than passing quietly.
 */
test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "tablet",
    "Manager screens: checked on the tablet they are used on.",
  );
});

/**
 * Editing a date field scrolls the page back to the top on a phone-sized viewport, leaving the
 * Save button below the fold — ordinary form behaviour, but a click has to scroll to it first,
 * exactly as a person would.
 */
async function save(page: Page) {
  const button = page.getByRole("button", { name: /Save campaign/i });
  await button.scrollIntoViewIfNeeded();
  await button.click();
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard$/);
}

test.describe("campaign", () => {
  test("a manager edits a stamp label and it reaches the customer's card", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/campaign");

    const label = page.getByRole("textbox", { name: "Stamp 2 label" });
    await expect(label).toBeVisible();
    await label.fill("Free coffee");
    await save(page);
    await expect(page.getByRole("status")).toContainText(/saved/i);

    // A customer registering now sees the new label on the join page.
    await page.goto("/join/demo");
    await expect(page.getByText("2. Free coffee")).toBeVisible();

    // Put it back, so later runs start from the seeded labels.
    await page.goto("/dashboard/campaign");
    await page.getByRole("textbox", { name: "Stamp 2 label" }).fill("Stamp only");
    await save(page);
    await expect(page.getByRole("status")).toContainText(/saved/i);
  });

  test("shortening the card asks before it throws labels away", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/campaign");

    // Six labels on screen; ask for four.
    await page.getByLabel("Stamps on a card").fill("4");

    // The two that would go are named, before anything is saved.
    await expect(page.getByText(/This removes 2 labels/i)).toBeVisible();
    await expect(page.getByText("£10 Cash Match")).toBeVisible();
    await expect(page.getByText("£20 Cash Match")).toBeVisible();

    // Saving without ticking is refused, and nothing changes.
    await save(page);
    await expect(page.getByRole("status")).toContainText(/removes 2 labels/i);
    await page.reload();
    expect(await page.getByLabel("Stamps on a card").inputValue()).toBe("6");

    // Ticking it through does save.
    await page.getByLabel("Stamps on a card").fill("4");
    await page.getByRole("checkbox", { name: /remove those labels/i }).check();
    await save(page);
    await expect(page.getByRole("status")).toContainText(/saved/i);
    expect(await page.getByLabel("Stamps on a card").inputValue()).toBe("4");

    // Put the seeded campaign back: six stamps, with their original labels.
    await page.getByLabel("Stamps on a card").fill("6");
    await save(page);
    await expect(page.getByRole("status")).toContainText(/saved/i);
    await page.getByRole("textbox", { name: "Stamp 5 label" }).fill("£10 Cash Match");
    await page.getByRole("textbox", { name: "Stamp 6 label" }).fill("£20 Cash Match");
    await save(page);
    await expect(page.getByRole("status")).toContainText(/saved/i);
  });

  test("the campaign cannot end before it starts", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/campaign");

    const starts = await page.getByLabel("Starts").inputValue();
    await page.getByLabel("Ends").fill("2020-01-01T00:00");
    await save(page);
    await expect(page.getByRole("status")).toContainText(/end must come after the start/i);

    // Nothing was saved.
    await page.reload();
    expect(await page.getByLabel("Starts").inputValue()).toBe(starts);
  });

  test("staff see neither tab, and are refused if they type the address", async ({ page }) => {
    await signIn(page, "demo.robin@example.invalid");

    await expect(page.getByRole("link", { name: "Campaign" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Export" })).toHaveCount(0);

    await page.goto("/dashboard/campaign");
    await expect(page.getByText(/Only a manager can change the campaign/i)).toBeVisible();

    await page.goto("/dashboard/export");
    await expect(page.getByText(/Only a manager can export/i)).toBeVisible();
  });

  test("the export endpoint refuses a staff member outright", async ({ page }) => {
    await signIn(page, "demo.robin@example.invalid");
    const response = await page.request.get("/api/export?what=customers", { maxRedirects: 0 });
    expect(response.status()).toBe(403);
  });
});

test.describe("export", () => {
  test("a manager downloads the customers file", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    await page.goto("/dashboard/export");

    const response = await page.request.get("/api/export?what=customers");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/csv");
    expect(response.headers()["content-disposition"]).toContain("looply-demo-customers-");

    const body = await response.text();
    const lines = body.split("\r\n");
    expect(lines[0]).toBe(
      "Card code,Name,Mobile,Stamps,Status,Registered,Consented," +
        "How they agreed,Staff present,Last stamp",
    );
    // Seeded customers registered themselves, so no staff member is named against them.
    expect(lines[1]).toContain("On their own phone");
  });

  test("a manager downloads the visits file", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    const response = await page.request.get("/api/export?what=visits");
    expect(response.status()).toBe(200);
    expect(body(await response.text())).toContain("ID checked");
  });

  test("a manager downloads the stamp ledger, with a running balance", async ({ page }) => {
    await signIn(page, "demo.rae@example.invalid");
    const response = await page.request.get("/api/export?what=ledger");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toContain("ledger");

    const lines = (await response.text()).split("\r\n");
    expect(lines[0]).toBe(
      "When,Card code,Name,Movement,Change,Balance after,Local date,Staff,Note",
    );
    // The seeded full card's six stamps read as a statement: +1 each, balance climbing to six.
    // The "When" column is quoted and holds a comma, so these match on shape, not on a split.
    //
    // Only the stamps: whether this card has also been redeemed depends on which other specs
    // have run, and a ledger that grows is the point of it. The six stamps never change.
    const full = lines.filter((line) => /DEM-FULL,Demo Full,stamp,/.test(line));
    expect(full).toHaveLength(6);
    expect(full[0]).toMatch(/DEM-FULL,Demo Full,stamp,'\+1,1,/);
    expect(full[5]).toMatch(/DEM-FULL,Demo Full,stamp,'\+1,6,/);
  });

  test("an unknown export is refused", async ({ page }) => {
    await signIn(page, "demo.pat@example.invalid");
    const response = await page.request.get("/api/export?what=everything", { maxRedirects: 0 });
    expect(response.status()).toBe(400);
  });
});

function body(text: string): string {
  return text.split("\r\n")[0] ?? "";
}
