import { test, expect, expectNoSidewaysScroll, open } from "./fixtures";

// No salary figure is hard-coded anywhere: assertions check structure,
// routing and honesty rules, never a number that changes with the data.

test("Homepage loads with headline, search and live stats", async ({ page }) => {
  await open(page, "/");
  await expect(page.locator("h1")).toContainText("Europe");
  await expect(page.getByPlaceholder("Search a role or company…")).toBeVisible();
  await expect(page.getByText(/companies/).first()).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("Search 'senior software engineer' from the homepage lands on the Senior level", async ({ page }) => {
  await open(page, "/");
  const box = page.getByPlaceholder("Search a role or company…");
  await box.fill("senior software engineer");
  await box.press("Enter");
  await page.waitForURL(/\/roles\/software-engineer/);
  expect(new URL(page.url()).pathname).toMatch(/^\/roles\/software-engineer(\/senior)?$/);
  const echo = page.locator("[data-search-echo]");
  await expect(echo).toContainText("senior software engineer");
  await expect(echo).toContainText("matched");
  await expectNoSidewaysScroll(page);
});

// Level + role queries: each must land on the role × level page or, when that
// level is below the n>=8 gate, on the role page WITH the "Showing all levels" note.
const LEVEL_QUERIES: [string, string, string][] = [
  ["junior data analyst", "data-analyst", "junior"],
  ["lead designer", "designer", "staff"],
  ["head of product", "product-manager", "director"],
  ["staff engineer", "software-engineer", "staff"],
  ["principal engineer", "software-engineer", "staff"],
  ["senior product manager", "product-manager", "senior"],
  ["junior software engineer", "software-engineer", "junior"],
  ["senior data scientist", "data-scientist", "senior"],
  ["director of engineering", "engineering-manager", "director"],
  ["senior account executive", "account-executive", "senior"],
];
for (const [q, role, level] of LEVEL_QUERIES) {
  test(`Level search "${q}" → ${role} (${level} or gated note)`, async ({ page }) => {
    await open(page, `/search?q=${encodeURIComponent(q)}`);
    const path = new URL(page.url()).pathname;
    expect([`/roles/${role}/${level}`, `/roles/${role}`], `"${q}" landed on ${path}`).toContain(path);
    const echo = page.locator("[data-search-echo]");
    await expect(echo, `"${q}" result header`).toContainText("matched");
    if (path === `/roles/${role}`) await expect(echo, `"${q}" gate note`).toContainText("Showing all levels");
  });
}

test("Unmatched words in a search are reported, never silently dropped", async ({ page }) => {
  await open(page, "/search?q=senior%20qwerty%20engineer%20xyz");
  await expect(page.locator("[data-search-echo]")).toContainText("Not used");
  await expect(page.locator("[data-search-echo]")).toContainText("qwerty");
});

test("Location type-ahead suggests a city and accepts it", async ({ page }) => {
  await open(page, "/");
  // The hero search's location box (the city ranking below has its own filter).
  const loc = page.getByPlaceholder("All locations").first();
  await loc.click();
  await loc.fill("Ber");
  const opt = page.getByRole("option", { name: /Berlin/ }).first();
  await expect(opt).toBeVisible();
  await opt.locator("button").dispatchEvent("mousedown");
  await expect(loc).toHaveValue(/Berlin/);
});

test("Role page: answer-first sentence, percentiles, official-statistics card", async ({ page }) => {
  await open(page, "/roles/software-engineer");
  await expect(page.locator("h1")).toHaveText(/Software Engineer/);
  await expect(page.locator("[data-answer-lead]")).toContainText("The median advertised base salary for a Software Engineer");
  await expect(page.locator("[data-percentiles]")).toContainText("90th percentile");
  await expect(page.locator("[data-official-stats]")).toContainText("Official statistics");
  await expectNoSidewaysScroll(page);
});

test("Role × level page renders its level", async ({ page }) => {
  await open(page, "/roles/software-engineer/senior");
  await expect(page.locator("h1")).toHaveText(/Senior Software Engineer/);
  await expect(page.locator("[data-percentiles]")).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("City pages: no multi-country location string is ever listed as a city", async ({ page }) => {
  await open(page, "/locations");
  const COUNTRIES = ["germany", "united-kingdom", "spain", "ireland", "france", "austria", "portugal", "switzerland", "netherlands", "belgium", "italy", "poland", "sweden"];
  const hrefs = await page.locator('a[href^="/locations/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href") || ""));
  const citySlugs = hrefs.filter((h) => !h.startsWith("/locations/country") && h !== "/locations/countries").map((h) => h.split("/")[2]);
  expect(citySlugs.length).toBeGreaterThan(5);
  for (const s of citySlugs) {
    const named = COUNTRIES.filter((c) => s.includes(c));
    expect(named.length, `"${s}" names several countries`).toBeLessThan(2);
  }
  const names = await page.locator('a[href^="/locations/"]').allInnerTexts();
  for (const n of names) expect(n, "city name contains a list separator").not.toMatch(/;/);
  await open(page, "/locations/london");
  await expect(page.locator("h1")).toHaveText(/London/);
  await expectNoSidewaysScroll(page);
});

test("Country page renders", async ({ page }) => {
  await open(page, "/locations/country/germany");
  await expect(page.locator("h1")).toHaveText(/Germany/);
  await expect(page.locator("[data-answer-lead]")).toContainText("Germany");
  await expectNoSidewaysScroll(page);
});

for (const [slug, name] of [["monzo", "Monzo"], ["wise", "Wise"]]) {
  test(`Company page: ${name}`, async ({ page }) => {
    await open(page, `/companies/${slug}`);
    await expect(page.locator("h1")).toContainText(name);
    await expect(page.getByText("Median advertised base").first()).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
}

test("Company page: a watchlist name (Uber) is honest, not a 404", async ({ page }) => {
  await open(page, "/companies/uber");
  await expect(page.locator("h1")).toContainText("Uber");
});

test("Role page: pay by country sits under the salary range, above latest postings", async ({ page }) => {
  await open(page, "/roles/software-engineer");
  const y = async (loc: ReturnType<typeof page.locator>) => (await loc.first().boundingBox())!.y;
  const range = await y(page.locator("[data-percentiles]"));
  const map = await y(page.locator("[data-pay-by-country]"));
  const latest = await y(page.getByText(/^Latest .* postings$/));
  expect(range).toBeLessThan(map);
  expect(map).toBeLessThan(latest);
});

test("Developer survey card: separate, labelled self-reported, with ODbL attribution", async ({ page }) => {
  await open(page, "/roles/backend");
  const card = page.locator("[data-dev-survey]");
  await expect(card).toContainText(/Developer survey \(self-reported, 20\d\d\)/);
  await expect(card).toContainText("Open Database License");
  await expect(card).toContainText("never blended");
  // Never inside the advertised percentile strip.
  expect(await page.locator("[data-percentiles] [data-dev-survey]").count()).toBe(0);
});

test("Compare Wise vs Monzo", async ({ page }) => {
  await open(page, "/compare?companies=wise,monzo");
  await expect(page.getByText("Wise").first()).toBeVisible();
  await expect(page.getByText("Monzo").first()).toBeVisible();
  await expect(page.getByText("Pay Score").first()).toBeVisible();
});

test("Compare: hiring footprint names every country, no sideways scroll", async ({ page }) => {
  await open(page, "/compare?companies=wise,monzo");
  const fp = page.locator("[data-footprint]");
  await expect(fp).toContainText("United Kingdom");
  await expect(fp.locator("svg").first()).toBeVisible(); // the map shows at every width
  await expectNoSidewaysScroll(page);
});

test("Compare by role: ?role= deep link shows each company's figure or 'Not enough yet'", async ({ page }) => {
  await open(page, "/compare?companies=wise,monzo&role=software-engineer");
  const sec = page.locator("[data-compare-role]");
  await expect(sec).toContainText("Compare for Software Engineer");
  for (const co of ["Wise", "Monzo"]) await expect(sec).toContainText(co);
  // Every company card is either a median (with n) or an honest "not enough yet".
  const text = await sec.innerText();
  expect((text.match(/Median advertised base|Not enough yet/g) || []).length).toBeGreaterThanOrEqual(2);
  await expectNoSidewaysScroll(page);
});

test("Leaderboards list countries and companies", async ({ page }) => {
  await open(page, "/leaderboards");
  await expect(page.locator("h1")).toBeVisible();
  expect(await page.locator('a[href^="/locations/country/"]').count()).toBeGreaterThan(3);
  expect(await page.locator('a[href^="/companies/"]').count()).toBeGreaterThan(3);
  await expectNoSidewaysScroll(page);
});

test("Add salary: fill the form up to submit (never submits)", async ({ page }) => {
  await open(page, "/add");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Submit for review" }) });
  const pick = async (label: string, typed: string, option: RegExp) => {
    const box = form.locator("label", { hasText: label }).getByRole("combobox");
    await box.click(); await box.fill(typed);
    await form.getByRole("option", { name: option }).first().locator("button").dispatchEvent("mousedown");
  };
  await pick("Role", "Software", /Software Engineer/);
  await form.locator('input[name="exact_title"]').fill("Senior Software Engineer");
  await pick("Company", "Wise", /^Wise/);
  await form.locator('input[name="base_eur"]').fill("75000");
  const valid = await form.evaluate((f) => (f as HTMLFormElement).checkValidity());
  expect(valid, "form validates with all required fields").toBe(true);
  await expect(form.getByRole("button", { name: "Submit for review" })).toBeEnabled();
  // Deliberately NOT clicking submit: no test data ever reaches the review queue.
});

test("Every footer link resolves", async ({ page }) => {
  await open(page, "/");
  const hrefs = [...new Set(await page.locator("footer a[href^='/']").evaluateAll((as) => as.map((a) => (a.getAttribute("href") || "").split("#")[0])))].filter(Boolean);
  expect(hrefs.length).toBeGreaterThan(8);
  for (const h of hrefs) {
    const r = await page.request.get(h);
    expect(r.status(), `footer link ${h}`).toBeLessThan(400);
  }
});

test("Pay map role search understands levels and offers Request / Add your salary", async ({ page }) => {
  await open(page, "/");
  const box = page.getByRole("combobox", { name: "Role", exact: true }).first();
  await box.scrollIntoViewIfNeeded();
  await box.click();
  await box.fill("lead data scientist");
  const list = page.getByRole("listbox").filter({ has: page.getByRole("option", { name: /Data Scientist/ }) }).first();
  const opt = list.getByRole("option", { name: /Staff\+ Data Scientist/ }).first();
  await expect(opt).toBeVisible();
  await opt.locator("button").dispatchEvent("mousedown");
  await expect(page.locator("[data-level-hint]")).toContainText("Staff+ Data Scientist");
  await box.click();
  await box.fill("zzqx underwater basket weaver");
  await expect(page.getByRole("link", { name: "Request it →" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Add your salary →" })).toBeVisible();
});

// Thin level + role searches: always the role x level page, or the role page
// with the gate note in the user's own words ("Lead (Staff+) has n=X").
const THIN: [string, string, string, string][] = [
  ["lead data scientist", "data-scientist", "staff", "Lead"],
  ["principal data scientist", "data-scientist", "staff", "Principal"],
  ["senior data engineer", "data-engineer", "senior", "Senior"],
  ["lead data engineer", "data-engineer", "staff", "Lead"],
  ["junior data scientist", "data-scientist", "junior", "Junior"],
  ["lead qa engineer", "qa-test", "staff", "Lead"],
  ["senior research scientist", "research-scientist", "senior", "Senior"],
  ["junior devops engineer", "devops-platform", "junior", "Junior"],
  ["lead ml engineer", "ml-ai-engineer", "staff", "Lead"],
  ["principal designer", "designer", "staff", "Principal"],
];
for (const [q, role, level, word] of THIN) {
  test(`Thin level search "${q}" lands on ${role} (level page or noted role page)`, async ({ page }) => {
    await open(page, `/search?q=${encodeURIComponent(q)}`);
    const path = new URL(page.url()).pathname;
    expect([`/roles/${role}/${level}`, `/roles/${role}`], `"${q}" landed on ${path}`).toContain(path);
    if (path === `/roles/${role}`) {
      await expect(page.locator("[data-search-echo]")).toContainText(`Showing all levels — ${word}`);
    } else {
      await expect(page.locator("[data-percentiles]")).toBeVisible();
    }
  });
}

test("Leaderboards: every table can be filtered", async ({ page }) => {
  await open(page, "/leaderboards");
  const filters = page.locator("[data-row-filter]");
  expect(await filters.count()).toBeGreaterThanOrEqual(8);
  // Filter the countries table to one country; the other rows hide.
  const countries = page.getByRole("searchbox", { name: "Filter countries" }).first();
  await countries.fill("Germany");
  await expect(page.locator("#countries li:visible")).toHaveCount(1);
  await expect(page.locator("#countries li:visible")).toContainText("Germany");
  await expectNoSidewaysScroll(page);
});

test("Logos: verified company logos load and show on leaderboard rows", async ({ page }) => {
  const r = await page.request.get("/logo/wise", { maxRedirects: 0 });
  expect(r.status(), "/logo/wise redirects to the verified icon").toBe(302);
  const miss = await page.request.get("/logo/no-such-company-xyz", { maxRedirects: 0 });
  expect(miss.status(), "unknown company -> letter-mark, never a failing request").toBe(200);
  expect(miss.headers()["x-logo"]).toBe("letter-mark");
  await open(page, "/leaderboards");
  const logos = page.locator('#overall img[src^="/logo/"]');
  expect(await logos.count()).toBeGreaterThan(5);
  // At least most of them actually rendered (letter-marks replace the rest).
  await page.locator("#overall").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const rendered = await logos.evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0).length);
  expect(rendered).toBeGreaterThan(3);
});
