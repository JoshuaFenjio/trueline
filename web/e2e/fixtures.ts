import { test as base, expect, type Page } from "@playwright/test";

// Every journey fails on a console error or an uncaught page exception.
// Known third-party noise can be listed here with a reason; it is empty today.
const IGNORE: RegExp[] = [
  // Reported with its URL by the response listener below instead.
  /^Failed to load resource: the server responded with a status of/,
  // A background prefetch cut short because the test (or a visitor) navigated
  // away mid-flight. Harmless: nothing was clicked. A real server failure
  // still shows up as an HTTP status from the response listener below.
  /^Failed to fetch RSC payload for .* Falling back to browser navigation\. TypeError: (network error|Failed to fetch|Load failed)/,
];

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error" && !IGNORE.some((r) => r.test(m.text()))) errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(`Uncaught: ${e.message}`));
    // Chrome's "Failed to load resource" console line omits the URL, so record
    // failed same-origin requests ourselves — the summary then names the file.
    page.on("response", (r) => {
      const u = new URL(r.url());
      if (r.status() >= 400 && u.origin === new URL(page.url() || "http://x").origin) errors.push(`HTTP ${r.status()} for ${u.pathname}${u.search}`);
    });
    await use(errors);
    expect(errors, "console errors on the page").toEqual([]);
  }, { auto: true }],
});
export { expect };

/** At phone width nothing may scroll sideways. */
export async function expectNoSidewaysScroll(page: Page) {
  const { sw, vw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }));
  expect(sw, `page is ${sw}px wide in a ${vw}px viewport`).toBeLessThanOrEqual(vw + 1);
}

export async function open(page: Page, path: string) {
  const res = await page.goto(path, { waitUntil: "domcontentloaded" });
  expect(res?.status(), `${path} HTTP status`).toBeLessThan(400);
  await page.waitForLoadState("networkidle").catch(() => {});
  return res;
}
