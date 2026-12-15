import { test, expect, open } from "./fixtures";

// Instant feedback. With the next page held back on purpose, the visitor must
// see the progress bar at once, the route's skeleton when they move to another
// section, and a spinner the moment a search is sent.
async function holdPage(page: import("@playwright/test").Page, re: RegExp, ms = 2500) {
  // Hold the PAGE request; let Next's prefetches through (they carry the
  // skeleton ahead of the click, as they do for any visitor).
  await page.route(re, async (r) => {
    if (!r.request().headers()["next-router-prefetch"]) await new Promise((res) => setTimeout(res, ms));
    await r.continue();
  });
}

test("Another section: progress bar, then that section's skeleton, then the page", async ({ page }) => {
  await open(page, "/companies/wise");
  await holdPage(page, /\/leaderboards\?sector=/);
  const link = page.locator('a[href^="/leaderboards?sector="]:visible').first();
  await link.hover();
  await page.waitForTimeout(1500); // reading time: the link's skeleton is prefetched
  await link.click();
  await expect(page.locator('[data-route-progress="running"]')).toBeAttached({ timeout: 1000 });
  await expect(page.locator("[data-skeleton]").first()).toBeVisible({ timeout: 1000 });
  await expect(page.locator("[data-skeleton]")).toHaveCount(0, { timeout: 15000 });
  await expect(page).toHaveURL(/\/leaderboards\?sector=/);
  await expect(page.locator('[data-route-progress="running"]')).toHaveCount(0, { timeout: 5000 });
});

test("Same page, new query: the progress bar runs until the new content lands", async ({ page }) => {
  await open(page, "/compare");
  await holdPage(page, /\/compare\?companies=/);
  await page.locator('a[href^="/compare?companies="]:visible').first().click();
  await expect(page.locator('[data-route-progress="running"]')).toBeAttached({ timeout: 1000 });
  await expect(page.locator("[data-compare-role]")).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-route-progress="running"]')).toHaveCount(0, { timeout: 5000 });
});

test("Search: the spinner shows the moment Enter is pressed", async ({ page }) => {
  await open(page, "/");
  await page.route(/\/search\?/, async (r) => { await new Promise((res) => setTimeout(res, 2500)); await r.continue(); });
  const input = page.getByRole("textbox", { name: "Search roles or companies" }).first();
  await input.fill("data engineer");
  await input.press("Enter");
  await expect(page.locator("[data-search-pending]").first()).toBeVisible({ timeout: 1000 });
  await expect(page).toHaveURL(/\/roles\/data-engineer/, { timeout: 20000 });
});
