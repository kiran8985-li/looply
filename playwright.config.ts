import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.APP_BASE_URL ?? "http://127.0.0.1:3000";

// PLAYWRIGHT_CHROMIUM_PATH lets a machine with a pre-installed Chromium skip the download.
const launchOptions = process.env.PLAYWRIGHT_CHROMIUM_PATH
  ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH, args: ["--no-sandbox"] }
  : {};

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: { baseURL, trace: "off" },
  // The dashboard is a tablet; the customer pages are phones. Definition of done covers both.
  projects: [
    { name: "android-chrome", use: { ...devices["Pixel 7"], launchOptions } },
    { name: "iphone-safari", use: { ...devices["iPhone 14"], browserName: "chromium", launchOptions } },
    { name: "tablet", use: { ...devices["iPad (gen 7) landscape"], browserName: "chromium", launchOptions } },
  ],
  webServer: {
    // Three browser projects register many demo customers from one address; the real limit is
    // exercised by its own unit tests, not by throttling the journeys.
    command: "pnpm dev --port 3000",
    env: {
      JOIN_RATE_LIMIT_PER_10_MIN: "100000",
      // The suite signs up tenants of its own, and the counting is shared and outlives a run.
      SIGNUP_RATE_LIMIT_PER_HOUR: "100000",
      PLAYWRIGHT: "1",
      // One seeded account is a platform admin, so the overview can be tested for what it
      // SHOWS as well as for who it turns away. A screen only ever tested for refusal might
      // not work at all.
      PLATFORM_ADMIN_EMAILS: "demo.morgan@example.invalid",
    },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
