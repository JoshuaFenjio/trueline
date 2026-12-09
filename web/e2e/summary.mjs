// Turns Playwright's JSON report into a plain-English Markdown summary for the
// GitHub Actions run page (and the terminal). One line per failed journey:
// what a visitor tried, on which screen size, and what went wrong.
import { readFileSync, existsSync } from "node:fs";

const FILE = new URL("../e2e-results/results.json", import.meta.url);
if (!existsSync(FILE)) {
  console.log("## Visitor tests\n\n⚠️ No results file — the test run did not start (install or network problem). See the step log.");
  process.exit(0);
}
const report = JSON.parse(readFileSync(FILE, "utf8"));
const SCREEN = { "mobile-375": "phone (375px)", "desktop-1440": "desktop (1440px)" };
const rows = [];
const walk = (suite) => {
  for (const spec of suite.specs ?? []) for (const t of spec.tests) {
    const last = t.results[t.results.length - 1];
    const status = t.status === "flaky" ? "flaky" : last?.status ?? "skipped";
    rows.push({ title: spec.title, screen: SCREEN[t.projectName] ?? t.projectName, status, error: last?.error?.message ?? "" });
  }
  for (const s of suite.suites ?? []) walk(s);
};
report.suites.forEach(walk);

const plain = (msg) => msg
  .replace(/\u001b\[[0-9;]*m/g, "")
  .split("\n").map((l) => l.trim()).filter(Boolean)
  .filter((l) => !/^(at |Call log|- )/.test(l)).slice(0, 3).join(" — ")
  .slice(0, 300);

const failed = rows.filter((r) => r.status === "failed" || r.status === "timedOut");
const flaky = rows.filter((r) => r.status === "flaky");
const passed = rows.filter((r) => r.status === "passed");
const base = process.env.BASE_URL || "https://trueline-azure.vercel.app";
const out = [];
out.push(`## Visitor tests — ${failed.length ? "❌ something a visitor would hit is broken" : "✅ all journeys work"}`);
out.push(`Tested **${base}** · ${passed.length} passed · ${failed.length} failed · ${flaky.length} passed only on retry.\n`);
if (failed.length) {
  out.push("### What broke");
  for (const f of failed) out.push(`- **${f.title}** on a ${f.screen}: ${plain(f.error) || "timed out"}`);
  out.push("\nScreenshots and step-by-step traces are in the `playwright-report` artifact on this run.");
}
if (flaky.length) {
  out.push("\n### Unreliable (passed on retry — worth a look)");
  for (const f of flaky) out.push(`- ${f.title} on a ${f.screen}`);
}
out.push("\n<details><summary>All journeys</summary>\n\n| Journey | Screen | Result |\n|---|---|---|");
for (const r of rows) out.push(`| ${r.title} | ${r.screen} | ${r.status === "passed" ? "✅ pass" : r.status === "flaky" ? "⚠️ flaky" : "❌ " + r.status} |`);
out.push("\n</details>");
console.log(out.join("\n"));
