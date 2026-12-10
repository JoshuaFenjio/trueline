// Re-test every verified icon from a NEUTRAL origin (about:blank), the way our
// pages embed it. logo_verify_browser.mjs originally ran its render test from
// the company's own homepage (same origin), so icons sent with
// "Cross-Origin-Resource-Policy: same-origin" passed there but are blocked on
// SalaryRadar (net::ERR_BLOCKED_BY_RESPONSE.NotSameOrigin). Drops those.
//   node logo_crossorigin_check.mjs web/lib/companyIcons.json
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "./web/node_modules/@playwright/test/index.mjs";
const file = process.argv[2];
const icons = JSON.parse(readFileSync(file, "utf8"));
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const page = await browser.newPage();
await page.goto("about:blank");
const urls = [...new Set(Object.values(icons).map((v) => v.icon))];
const ok = new Map();
for (let i = 0; i < urls.length; i += 40) {
  const batch = urls.slice(i, i + 40);
  const res = await page.evaluate((list) => Promise.all(list.map((src) => new Promise((r) => {
    const img = new Image(); const t = setTimeout(() => r(false), 12000);
    img.onload = () => { clearTimeout(t); r(img.naturalWidth > 0); };
    img.onerror = () => { clearTimeout(t); r(false); };
    img.referrerPolicy = "no-referrer"; img.src = src;
  }))), batch);
  batch.forEach((u, k) => ok.set(u, res[k]));
}
await browser.close();
const kept = Object.fromEntries(Object.entries(icons).filter(([, v]) => ok.get(v.icon)));
writeFileSync(file, JSON.stringify(kept).replace(/},"/g, '},\n"'));
console.log(`cross-origin OK: ${Object.keys(kept).length} of ${Object.keys(icons).length} companies (${[...ok.values()].filter(Boolean).length}/${urls.length} icon URLs)`);
