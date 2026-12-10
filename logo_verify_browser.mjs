// Browser verification for logo_sweep_v3 (see that file for the domain rules).
// For each known company domain, load the company's OWN homepage in headless
// Chrome (it must resolve to that domain), collect the icons it declares
// (<link rel*="icon">) — on its own domain or its own CDN, since the homepage
// itself names them — plus /favicon.ico on the domain, and accept the first
// one that actually renders as an image when embedded cross-origin (the way
// /logo/[slug] serves it). Rule agreed 2026-12-10: own domain OR declared by
// the company's own homepage; never guessed, always browser-verified. Bot-protected homepages that a plain HTTP client is
// refused by are verified the way a visitor's browser sees them.
//
//   node logo_verify_browser.mjs <plan.json> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "./web/node_modules/@playwright/test/index.mjs";

const [planFile, outFile] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(planFile, "utf8")); // {company: [domain, source]}
const TWO = new Set(["co.uk", "org.uk", "ac.uk", "com.tr", "co.za", "com.au", "co.il", "com.pl", "com.br", "co.at", "com.cy", "com.mt", "com.gr"]);
const reg = (h) => { const p = (h || "").toLowerCase().split("."); const l2 = p.slice(-2).join("."); return TWO.has(l2) && p.length >= 3 ? p.slice(-3).join(".") : l2; };

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" });
const domains = [...new Set(Object.values(plan).map(([d]) => d))];
const result = {};
let done = 0;

// Render tests run on a NEUTRAL page (about:blank), as our site embeds icons:
// testing from the company's own homepage let "Cross-Origin-Resource-Policy:
// same-origin" icons pass and then fail on SalaryRadar.
const neutral = await ctx.newPage();
await neutral.goto("about:blank");

async function verify(domain) {
  const page = await ctx.newPage();
  try {
    let cands = [];
    for (const base of [`https://${domain}/`, `https://www.${domain}/`]) {
      try {
        await page.goto(base, { waitUntil: "domcontentloaded", timeout: 20000 });
        if (reg(new URL(page.url()).hostname) !== domain) continue;
        const links = await page.$$eval('link[rel*="icon" i]', (ls) => ls.map((l) => ({ href: l.href, rel: (l.rel || "").toLowerCase(), sizes: l.getAttribute("sizes") || "" })));
        links.sort((a, b) => (a.rel.includes("apple") ? 0 : 1) - (b.rel.includes("apple") ? 0 : 1));
        cands = [...links.map((l) => ({ u: l.href, declared: true })), { u: new URL("/favicon.ico", page.url()).href, declared: false }];
        break;
      } catch { /* try www. */ }
    }
    for (const { u, declared } of cands) {
      if (!u || u.startsWith("data:")) continue;
      // Undeclared fallbacks (/favicon.ico) must be on the company's own domain;
      // declared icons may live on its CDN because its own homepage names them.
      if (!declared && reg(new URL(u).hostname) !== domain) continue;
      // Cross-origin render test from a neutral page, as the site will use it.
      const ok = await neutral.evaluate((src) => new Promise((res) => {
        const img = new Image(); const t = setTimeout(() => res(false), 10000);
        img.onload = () => { clearTimeout(t); res(img.naturalWidth > 0 && img.naturalHeight > 0); };
        img.onerror = () => { clearTimeout(t); res(false); };
        img.referrerPolicy = "no-referrer"; img.src = src;
      }), u).catch(() => false);
      if (ok) return u;
    }
    return null;
  } finally { await page.close(); }
}

const queue = [...domains];
await Promise.all(Array.from({ length: 10 }, async () => {
  while (queue.length) {
    const d = queue.shift();
    result[d] = await verify(d).catch(() => null);
    if (++done % 100 === 0) console.log(`${done}/${domains.length}`);
  }
}));
await browser.close();
const out = {};
for (const [co, [d, src]] of Object.entries(plan)) if (result[d]) out[co] = { domain: d, icon: result[d], source: src };
// Sorted keys for a stable diff. (A key-list replacer would filter nested
// keys too, so sort first and serialise normally.)
const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
writeFileSync(outFile, JSON.stringify(sorted).replace(/},"/g, '},\n"'));
console.log(`verified ${Object.keys(out).length} of ${Object.keys(plan).length} companies (${Object.values(result).filter(Boolean).length}/${domains.length} domains)`);
