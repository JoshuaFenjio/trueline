import { defineConfig, devices } from "@playwright/test";

// Visitor journeys against a deployed site (production by default).
//   BASE_URL=https://… npx playwright test        # any deployment
//   PW_CHANNEL=chrome npx playwright test          # use installed Google Chrome locally
// Every journey runs at 375px (phone) and 1440px (desktop).
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 4,
  reporter: [["list"], ["json", { outputFile: "e2e-results/results.json" }], ["html", { outputFolder: "e2e-results/html", open: "never" }]],
  use: {
    baseURL: process.env.BASE_URL || "https://trueline-azure.vercel.app",
    channel: process.env.PW_CHANNEL || undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "mobile-375", use: { ...devices["iPhone 13"], viewport: { width: 375, height: 812 }, browserName: "chromium", defaultBrowserType: "chromium" } },
    { name: "desktop-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
});
