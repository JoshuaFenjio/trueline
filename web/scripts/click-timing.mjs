// Click-to-content on 10 key routes, as a visitor experiences it: load a page
// that links to the route, scroll the link into view, pause 1 s (reading
// time, during which Next may prefetch), click, and time two moments:
//   feedback: the old page's <h1> is gone or a loading skeleton is shown
//   content:  the URL is the target and the new page's <h1> is visible
// Median of 3 runs per route.
// Usage (from web/): node scripts/click-timing.mjs https://site [runs] > out.json
import { chromium } from "@playwright/test";

const BASE = process.argv[2] || "http://localhost:3217";
const RUNS = +(process.argv[3] || 3);
const ROUTES = [
  ["/", "/roles"], ["/roles", "/"], ["/roles/software-engineer", "/roles"],
  ["/locations", "/"], ["/locations/country/germany", "/locations/countries"],
  ["/companies", "/"], ["/companies/monzo", "/compare?companies=wise,monzo"], ["/leaderboards", "/"],
  ["/compare", "/"], ["/methodology", "/"],
];
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const out = [];
for (const [target, from] of ROUTES) {
  const fb = [], ct = [];
  for (let i = 0; i < RUNS; i++) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(BASE + from + (from.includes("?") ? "&" : "?") + "t=" + Date.now() + i, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(2500); // settle (networkidle can hang on a slow background prefetch)
    const link = page.locator(`a[href="${target}"]:visible`).first();
    await link.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    const oldH1 = (await page.locator("h1").first().textContent()) ?? "";
    const t0 = await page.evaluate(() => performance.now());
    await link.click();
    const tFb = await page.waitForFunction((old) => {
      const h = document.querySelector("h1");
      return (document.querySelector("[data-skeleton]") || !h || h.textContent !== old) ? performance.now() : false;
    }, oldH1, { polling: "raf", timeout: 30000 }).then((h) => h.jsonValue());
    const tCt = await page.waitForFunction(([t, old]) => {
      const h = document.querySelector("h1");
      return location.pathname === t && h && h.textContent !== old && !document.querySelector("[data-skeleton]") && h.getBoundingClientRect().height > 0 ? performance.now() : false;
    }, [target, oldH1], { polling: "raf", timeout: 30000 }).then((h) => h.jsonValue());
    fb.push(Math.round(tFb - t0)); ct.push(Math.round(tCt - t0));
    await page.close();
  }
  out.push({ route: target, from, feedbackMs: med(fb), contentMs: med(ct), runs: { fb, ct } });
  console.error(target.padEnd(30), "feedback", med(fb), "content", med(ct), JSON.stringify(ct));
}
await browser.close();
console.log(JSON.stringify(out, null, 2));
