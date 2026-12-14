// Before/after sample sizes for the 12-month statistics window.
//   before = open ads only, no repost dedupe (the site until 2026-12)
//   after  = every ad first seen in the last 12 months, reposts collapsed
// Usage (from web/): npx tsx scripts/window-report.ts > report.md
// Reads SUPABASE_URL + SUPABASE_SERVICE_KEY (or SUPABASE_ANON_KEY) from env.
import { mapRow, dedupeReposts, SELECT_COLS, WINDOW_DAYS, type Posting } from "../lib/corpus";
import { median } from "../lib/stats";

const URL_ = process.env.SUPABASE_URL!;
const KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY!;

async function fetchAll(): Promise<any[]> {
  const since = new Date(Date.now() - WINDOW_DAYS * 864e5).toISOString();
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const q = `${URL_}/rest/v1/job_postings?select=${SELECT_COLS}&first_seen=gte.${since}&order=id.asc`;
    const res = await fetch(q, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + 999}` } });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const page = (await res.json()) as any[];
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out;
}

const sal = (rows: Posting[]) => rows.filter((p) => p.annual !== null);
function group(rows: Posting[], key: (p: Posting) => string | null) {
  const m = new Map<string, number[]>();
  for (const p of sal(rows)) { const k = key(p); if (!k) continue; (m.get(k) || m.set(k, []).get(k)!).push(p.annual!); }
  return m;
}
const eur = (n: number | null) => (n == null ? "—" : `€${Math.round(n / 1000)}k`);
const med = (v?: number[]) => (v && v.length >= 8 ? median(v) : null);

(async () => {
  const raw = await fetchAll();
  const mapped = raw.map(mapRow).filter((p): p is Posting => p !== null);
  const before = mapped.filter((p) => p.active);
  const after = dedupeReposts(mapped);
  const L: string[] = [];
  L.push(`# 12-month window: before/after (${new Date().toISOString().slice(0, 10)})`, "");
  L.push(`| | before (open only) | after (12 months, deduped) |`, `|---|---:|---:|`);
  L.push(`| rows | ${before.length} | ${after.length} |`);
  L.push(`| salaried (usable) | ${sal(before).length} | ${sal(after).length} |`);
  L.push(`| of which closed ads | 0 | ${sal(after).filter((p) => !p.active).length} |`);
  L.push(`| reposts collapsed (all rows) | — | ${mapped.length - after.length} |`, "");

  for (const [title, key, gate] of [["Country", (p: Posting) => p.country, 8], ["Role", (p: Posting) => p.roleFamily, 8]] as const) {
    const b = group(before, key), a = group(after, key);
    const names = [...a.keys()].sort((x, y) => a.get(y)!.length - a.get(x)!.length);
    const shown = title === "Role" ? names.filter((n) => n !== "Other").slice(0, 20) : names.filter((n) => a.get(n)!.length >= 3);
    const clearB = [...b.values()].filter((v) => v.length >= gate).length, clearA = [...a.values()].filter((v) => v.length >= gate).length;
    L.push(`## ${title === "Role" ? "Top 20 roles" : "Countries"} — salaried n (median shown at n≥8)`, "");
    L.push(`${title === "Role" ? "Roles" : "Countries"} clearing the n≥8 gate: **${clearB} → ${clearA}**`, "");
    L.push(`| ${title} | n before | n after | Δ | median before | median after |`, `|---|---:|---:|---:|---:|---:|`);
    for (const n of shown) {
      const nb = b.get(n)?.length ?? 0, na = a.get(n)!.length;
      L.push(`| ${n} | ${nb} | ${na} | ${na - nb >= 0 ? "+" : ""}${na - nb} | ${eur(med(b.get(n)))} | ${eur(med(a.get(n)))} |`);
    }
    L.push("");
  }
  // Role × country pages that publish a median
  const rc = (rows: Posting[]) => [...group(rows.filter((p) => p.roleFamily !== "Other"), (p) => (p.country ? `${p.roleFamily}|${p.country}` : null)).values()].filter((v) => v.length >= 8).length;
  L.push(`Role × country combinations with a median (n≥8): **${rc(before)} → ${rc(after)}**`);
  console.log(L.join("\n"));
})();
