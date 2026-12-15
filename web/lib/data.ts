import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { getSupabase, isConfigured } from "./supabase";
import {
  spread, percentileRank, median, Spread, computeTrend, Trend,
} from "./stats";
import { isTrainee, Level, LEVELS, levelSlug } from "./levels";
import { sectorOf, Sector } from "./sectors";
import { resolvePlace, isMultiCountry } from "./geo";
import { iso2 } from "./flags";
import { slugify, eur as eurFmt } from "./format";
import { getServiceClient } from "./admin";

export { isConfigured };

// ---------------------------------------------------------------------------
// The statistics corpus + the single cached fetch (hourly revalidate).
// Row mapping, the window and repost dedupe live in ./corpus (pure, shared
// with offline reports).
// ---------------------------------------------------------------------------
import { mapRow, dedupeReposts, SELECT_COLS, WINDOW_DAYS, EMEA_CURRENCIES, SALARY_FILTERED_FEEDS, type Posting } from "./corpus";
export { SALARY_FILTERED_FEEDS, WINDOW_LABEL, WINDOW_DAYS } from "./corpus";
export type { Posting } from "./corpus";

/**
 * THE disclosure rate, everywhere on the site: share of ads that state a
 * salary, counted over complete employer feeds only. Null when the slice has
 * no such ads (e.g. a company we only see through a salaried-only board) —
 * a rate we can't measure is shown as "—", never as 100%.
 */
export function disclosureRate(rows: { fullFeed: boolean; disclosed: boolean }[]): { pct: number | null; base: number } {
  const full = rows.filter((p) => p.fullFeed);
  if (full.length === 0) return { pct: null, base: 0 };
  return { pct: Math.round((full.filter((p) => p.disclosed).length / full.length) * 100), base: full.length };
}

function parseDate(s: string | null): number {
  if (!s) return 0;
  const t = Date.parse(s);
  return Number.isNaN(t) ? 0 : t;
}

// Cache is SHARDED. The full Posting[] (~2.9MB) exceeds Next's 2MB
// unstable_cache item limit, so caching it whole silently no-ops and every
// request re-fetched Supabase. Each shard is a bounded row window (~2k rows,
// well under 2MB) cached independently and keyed by shard index; getData()
// stitches them. SHARDS gives ample headroom above the current ~9.3k rows.
const SHARD_ROWS = 2000;
// 120k-row capacity. Since 2026-12 the corpus is every ad first seen in the
// last 12 months, open AND closed (~69.5k rows on 2026-12-14, growing until
// the window starts rolling in June 2027). getData() warns loudly if the last
// shard ever fills.
const SHARDS = 60;

// Window start, truncated to the UTC day so every shard filled on the same
// day uses the same cutoff (shard windows stay aligned).
function windowStartIso(): string {
  const d = new Date(Date.now() - WINDOW_DAYS * 864e5);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

const _fetchShard = unstable_cache(
  async (shard: number): Promise<Posting[]> => {
    const sb = getSupabase();
    if (!sb) return [];
    const base = shard * SHARD_ROWS;
    const out: Posting[] = [];
    const PAGE = 1000;
    for (let from = base; from < base + SHARD_ROWS; from += PAGE) {
      // A failed page must NEVER be cached as if it were data: returning a
      // short shard here once cached 2,972 of 32,972 rows for an hour. Retry,
      // then throw — unstable_cache stores nothing on a throw, so production
      // keeps serving the last good shard and a cold cache fails loudly.
      let data: any[] | null = null, lastErr: unknown = null;
      for (let attempt = 0; attempt < 3 && data === null; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 400 * attempt));
        const res = await sb
          .from("job_postings").select(SELECT_COLS).gte("first_seen", windowStartIso())
          // Primary-key order: an index scan (a company sort over ~70k rows
          // hit the statement timeout at deep offsets), and new rows append
          // to the last shard instead of shifting every window.
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (res.error) lastErr = res.error; else data = res.data ?? [];
      }
      if (data === null) throw new Error(`[data] shard ${shard} rows ${from}+ failed after 3 attempts: ${(lastErr as any)?.message ?? lastErr}`);
      if (data.length === 0) break;
      for (const r of data) { const p = mapRow(r); if (p) out.push(p); }
      if (data.length < PAGE) break;
    }
    return out;
  },
  ["trueline-shard-v36-12mo"],
  { revalidate: 3600 }
);

// cache(): one load per server request. Pages and routes call several helpers
// that each call getData(); without this every call re-read and re-parsed all
// shards from the data cache (/search did it 7 times: 10-65 s per query).
// The stitched corpus is also kept in process memory for a few minutes. The
// cached helpers at the bottom of this file each run in their own
// unstable_cache scope, where React's per-request cache() doesn't reach — so
// without this every helper re-read and re-parsed all ~32 shards (~64k rows),
// which stalled the build and cost warm instances seconds per page. Shards
// still revalidate hourly; this adds at most MEM_TTL of staleness.
const MEM_TTL = 10 * 60 * 1000;
let mem: { at: number; rows: Promise<Posting[]> } | null = null;
export const getData = cache(async function getData(): Promise<Posting[]> {
  if (mem && Date.now() - mem.at < MEM_TTL) return mem.rows;
  const rows = loadCorpus();
  mem = { at: Date.now(), rows };
  derived.clear(); // results computed from the previous corpus (see memo)
  rows.catch(() => { if (mem?.rows === rows) mem = null; }); // never keep a failed load
  return rows;
});
async function loadCorpus(): Promise<Posting[]> {
  // Parallel cached shards, stitched. Warm requests hit N small cache entries
  // (no Supabase round-trip); id ordering keeps shard windows deterministic
  // across requests so the same rows land in the same shard.
  // At most 5 shards in flight. A cold cache used to fire all 20 at once
  // (40 PostgREST queries), which exhausted Supabase's small connection pool
  // ("Timed out acquiring connection from connection pool") whenever several
  // cold server instances filled at the same moment. Warm reads are cache hits.
  const shards: Posting[][] = [];
  for (let i = 0; i < SHARDS; i += 5) {
    shards.push(...(await Promise.all(Array.from({ length: Math.min(5, SHARDS - i) }, (_, k) => _fetchShard(i + k)))));
  }
  // A full last shard means rows beyond capacity were not fetched.
  if (shards[SHARDS - 1].length >= SHARD_ROWS * 0.9) console.error(`[data] shard capacity nearly exhausted: raise SHARDS (${SHARDS})`);
  // Reposts collapse to one ad (company + normalised title + location + band).
  return dedupeReposts(shards.flat());
}

const usable = (rows: Posting[]) => rows.filter((r) => r.annual !== null) as (Posting & { annual: number })[];

// Gates
const N_MEDIAN = 8;
const N_COMPANY = 3;
// Flagship gate: the map insight card's #1 country slot needs a deeper sample
// than the standard median gate before we headline it as the top payer. Below
// this, the insight features the highest-median country that does clear it.
const N_FLAGSHIP = 15;

// A market where one employer supplies most postings is real data but a
// misleading "market" rate. Flag > 60% single-company concentration.
export { CONCENTRATION_GATE } from "./payScale";
export interface Concentration { company: string; share: number }
function topCompanyShare(rows: { company: string }[]): Concentration | null {
  if (rows.length === 0) return null;
  const c = new Map<string, number>();
  for (const r of rows) c.set(r.company, (c.get(r.company) || 0) + 1);
  let company = "", n = 0;
  for (const [co, k] of c) if (k > n) { company = co; n = k; }
  return { company, share: n / rows.length };
}

// ---------------------------------------------------------------------------
// Generic slice
// ---------------------------------------------------------------------------
export interface Slice {
  spread: Spread | null;
  n: number;
  gated: boolean;
}
export function sliceOf(rows: Posting[], pred: (p: Posting) => boolean): Slice {
  const vals = usable(rows).filter(pred).map((r) => r.annual);
  const sp = spread(vals);
  const gated = !sp || sp.n < N_MEDIAN;
  return { spread: gated ? null : sp, n: vals.length, gated };
}

// ---------------------------------------------------------------------------
// Latest refresh timestamp (alive signal) — max(last_seen) across postings.
// ---------------------------------------------------------------------------
export const getLastRefreshed = unstable_cache(
  async (): Promise<string | null> => {
    const sb = getSupabase();
    if (!sb) return null;
    const { data } = await sb
      .from("job_postings")
      .select("last_seen")
      .order("last_seen", { ascending: false })
      .limit(1);
    return (data?.[0] as any)?.last_seen ?? null;
  },
  ["trueline-last-refreshed"],
  { revalidate: 600 }
);

// ---------------------------------------------------------------------------
// Live stats (home pill)
// ---------------------------------------------------------------------------
const _getLiveStats = async () => {
  const rows = await getData();
  const u = usable(rows);
  return {
    companies: new Set(rows.map((r) => r.company)).size,
    postings: rows.length, // total live EMEA roles we track
    disclosed: rows.filter((r) => r.disclosed).length, // published a salary
    salaried: u.length, // disclosed AND usable for a median
    cities: new Set(u.map((r) => r.city).filter(Boolean)).size,
    titles: new Set(rows.map((r) => r.title.trim().toLowerCase()).filter(Boolean)).size, // distinct job titles tracked
  };
};

// ---------------------------------------------------------------------------
// Company stats + board
// ---------------------------------------------------------------------------
export interface CompanyStat {
  company: string; slug: string; sector: Sector;
  midpoint: number; n: number; activeN: number; disclosedN: number;
  disclosurePct: number | null; disclosureBase: number; // rate over employer-board ads (see disclosureRate)
  payScore: number; sectorRank: number; sectorTotal: number; trend: Trend;
}

// Board-sourced rows whose employer is anonymised (e.g. Landing.jobs "our
// client…"). They count in role/country/city medians but must never appear as a
// company — no company page, no ranking.
const ANON_EMPLOYERS = new Set(["Landing.jobs (employer undisclosed)"]);

function midpointByCompany(rows: Posting[]) {
  const m = new Map<string, number[]>();
  for (const r of usable(rows)) {
    if (ANON_EMPLOYERS.has(r.company)) continue;
    const a = m.get(r.company) || []; a.push(r.annual); m.set(r.company, a);
  }
  return m;
}

// Cached for the data's hour: ~1,000 small rows (well under the 2 MB cache
// item limit), but expensive to derive — company pages, leaderboards, compare
// and search all start from it.
export const getCompaniesBoard = unstable_cache(async (): Promise<CompanyStat[]> => _companiesBoard(), ["companies-board-v2"], { revalidate: 3600 });
const _companiesBoard = async (): Promise<CompanyStat[]> => {
  const rows = await getData();
  const now = Date.now();
  const midpoints = midpointByCompany(rows);
  const activeByCompany = new Map<string, Posting[]>();
  for (const r of rows) {
    const a = activeByCompany.get(r.company) || []; a.push(r); a && activeByCompany.set(r.company, a);
  }

  const base = [...midpoints.entries()]
    .filter(([, v]) => v.length >= N_COMPANY)
    .map(([company, v]) => {
      const active = activeByCompany.get(company) || [];
      const disclosedN = active.filter((p) => p.disclosed).length;
      const rate = disclosureRate(active);
      const trend = computeTrend(
        usable(active).map((p) => ({ dateMs: p.dateMs, value: p.annual })), now
      );
      return {
        company, slug: slugify(company), sector: sectorOf(company),
        midpoint: median(v), n: v.length, activeN: active.length, disclosedN,
        disclosurePct: rate.pct, disclosureBase: rate.base,
        trend,
      };
    });

  // Pay Score + sector rank within sector peers.
  const bySector = new Map<Sector, typeof base>();
  for (const c of base) {
    const a = (bySector.get(c.sector) || []) as typeof base; a.push(c); bySector.set(c.sector, a);
  }
  const withScore: CompanyStat[] = base.map((c) => {
    const peers = bySector.get(c.sector)!;
    const peerMids = peers.map((p) => p.midpoint);
    const ranked = [...peers].sort((a, b) => b.midpoint - a.midpoint);
    return {
      ...c,
      payScore: percentileRank(peerMids, c.midpoint),
      sectorRank: ranked.findIndex((p) => p.company === c.company) + 1,
      sectorTotal: peers.length,
    };
  });
  return withScore.sort((a, b) => b.midpoint - a.midpoint);
};

// ---------------------------------------------------------------------------
// Lists / reverse lookups
// ---------------------------------------------------------------------------
const _getRoleFamilies = async (): Promise<string[]> => {
  const rows = await getData();
  const c = new Map<string, number>();
  for (const r of usable(rows)) c.set(r.roleFamily, (c.get(r.roleFamily) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
};
const _getCityList = async (): Promise<{ city: string; n: number }[]> => {
  const rows = await getData();
  const c = new Map<string, number>();
  for (const r of usable(rows)) if (r.city) c.set(r.city, (c.get(r.city) || 0) + 1);
  return [...c.entries()].map(([city, n]) => ({ city, n })).sort((a, b) => b.n - a.n);
};
const _getCountryList = async (): Promise<{ country: string; n: number }[]> => {
  const rows = await getData();
  const c = new Map<string, number>();
  for (const r of usable(rows)) if (r.country) c.set(r.country, (c.get(r.country) || 0) + 1);
  return [...c.entries()].map(([country, n]) => ({ country, n })).sort((a, b) => b.n - a.n);
};

// Index rows for the hub pages: every entity with its posting count and a
// gated median (null under N_MEDIAN, so we never invent a number).
export interface IndexEntity { name: string; slug: string; n: number; median: number | null; concentration: Concentration | null; }
function indexBy(rows: Posting[], key: (p: Posting) => string | null): IndexEntity[] {
  const m = new Map<string, (Posting & { annual: number })[]>();
  for (const r of usable(rows)) {
    const k = key(r); if (!k) continue;
    const a = m.get(k) || []; a.push(r); m.set(k, a);
  }
  return [...m.entries()]
    .map(([name, rs]) => ({
      name, slug: slugify(name), n: rs.length,
      median: rs.length >= N_MEDIAN ? Math.round(median(rs.map((r) => r.annual))) : null,
      concentration: topCompanyShare(rs),
    }))
    .sort((a, b) => (b.median ?? 0) - (a.median ?? 0) || b.n - a.n);
}
const _getRoleIndex = async (): Promise<IndexEntity[]> => indexBy(await getData(), (p) => p.roleFamily);
// Most-active roles by new postings in the last 30 days (real recency signal).
const _getRoleActivity = async (): Promise<{ role: string; slug: string; recentN: number }[]> => {
  const rows = await getData();
  const now = Date.now(), cutoff = now - 30 * 24 * 60 * 60 * 1000;
  const m = new Map<string, number>();
  for (const p of rows) {
    if (!p.roleFamily || p.roleFamily === "Other" || !p.dateMs || p.dateMs < cutoff || p.dateMs > now) continue;
    m.set(p.roleFamily, (m.get(p.roleFamily) || 0) + 1);
  }
  return [...m.entries()].map(([role, recentN]) => ({ role, slug: slugify(role), recentN })).sort((a, b) => b.recentN - a.recentN);
};
const _getCountryIndex = async (): Promise<IndexEntity[]> => indexBy(await getData(), (p) => p.country);
const _getCityIndex = async (): Promise<IndexEntity[]> => indexBy(await getData(), (p) => p.city);

// Europe pay map — per-role country medians + top payers, for the choropleth.
// eurMedian/eurN describe the SAME country using ONLY natively-EUR postings (no
// FX conversion). The map's currency toggle switches between median (all EMEA
// currencies normalized to EUR via FX) and eurMedian (EUR-only) so a user can
// see the ranking without the FX-normalization assumption. Non-Eurozone markets
// (UK/Sweden/Poland…) simply drop out of EUR-only mode — honest, not hidden.
export interface CountryPay { country: string; median: number | null; n: number; eurMedian: number | null; eurN: number; topPayers: { company: string; median: number }[]; concentration: Concentration | null; }
export interface RolePay { emeaMedian: number; eurEmeaMedian: number; countries: CountryPay[]; }
export interface EuropePayData { roles: string[]; data: Record<string, RolePay>; }

const isEur = (p: Posting) => (p.currency || "EUR").toUpperCase() === "EUR";

function rolePay(rows: (Posting & { annual: number })[]): RolePay {
  const emeaMedian = rows.length ? Math.round(median(rows.map((r) => r.annual))) : 0;
  const eurRows = rows.filter(isEur);
  const eurEmeaMedian = eurRows.length ? Math.round(median(eurRows.map((r) => r.annual))) : 0;
  const byCountry = new Map<string, (Posting & { annual: number })[]>();
  for (const r of rows) {
    if (!r.country) continue;
    const a = byCountry.get(r.country) || []; a.push(r); byCountry.set(r.country, a);
  }
  const countries: CountryPay[] = [];
  for (const [country, ps] of byCountry) {
    const byCo = new Map<string, number[]>();
    for (const p of ps) { const a = byCo.get(p.company) || []; a.push(p.annual); byCo.set(p.company, a); }
    const topPayers = [...byCo.entries()]
      .filter(([, v]) => v.length >= N_COMPANY)
      .map(([company, v]) => ({ company, median: Math.round(median(v)) }))
      .sort((a, b) => b.median - a.median).slice(0, 3);
    const eurPs = ps.filter(isEur);
    countries.push({
      country, n: ps.length,
      median: ps.length >= N_MEDIAN ? Math.round(median(ps.map((p) => p.annual))) : null,
      eurN: eurPs.length,
      eurMedian: eurPs.length >= N_MEDIAN ? Math.round(median(eurPs.map((p) => p.annual))) : null,
      topPayers, concentration: topCompanyShare(ps),
    });
  }
  return { emeaMedian, eurEmeaMedian, countries };
}

const _getEuropePayData = async (): Promise<EuropePayData> => {
  const all = usable(await getData());
  const roles = await getRoleFamilies();
  const data: Record<string, RolePay> = { "All roles": rolePay(all) };
  for (const role of roles) data[role] = rolePay(all.filter((r) => r.roleFamily === role));
  return { roles, data };
};

// Salaried postings per sector — for the homepage sector chip row.
const _getSectorCounts = async (): Promise<{ sector: Sector; n: number }[]> => {
  const rows = await getData();
  const m = new Map<Sector, number>();
  for (const r of usable(rows)) m.set(r.sector, (m.get(r.sector) || 0) + 1);
  return [...m.entries()].map(([sector, n]) => ({ sector, n })).sort((a, b) => b.n - a.n);
};

// Most-recent salaried postings, in their ORIGINAL currency, for the live
// proof-of-life cards on the homepage fold.
export interface LiveCard {
  company: string; slug: string; role: string; city: string; country: string | null;
  currency: string; amount: number; postedAt: string | null;
}
export const getRecentSalaried = unstable_cache(
  async (): Promise<LiveCard[]> => {
    const sb = getSupabase();
    if (!sb) return [];
    const { data } = await sb
      .from("job_postings")
      .select("company,role_family,title,city,location,country,salary_min,salary_max,salary_period,salary_eur_min,salary_eur_max,currency,posted_at,region,multi_market")
      .eq("status", "active").neq("salary_source", "none")
      .not("salary_min", "is", null).not("posted_at", "is", null)
      .order("posted_at", { ascending: false })
      .limit(200);
    const out: LiveCard[] = [];
    const seen = new Set<string>();
    for (const r of (data as any[]) || []) {
      if (r.region === "NONEMEA") continue;
      if (isTrainee(r.title)) continue;
      // Annual postings only — sidesteps noisy month/hour period tags so every
      // figure on the flagship row is unambiguous and correct as shown.
      if ((r.salary_period || "year").toLowerCase() !== "year") continue;
      // EMEA-currency only — keep the proof-of-life row on-brand (no USD leaks).
      if (!EMEA_CURRENCIES.has((r.currency || "").toUpperCase())) continue;
      const eLo = r.salary_eur_min, eHi = r.salary_eur_max || r.salary_eur_min;
      if (!eLo || eLo < 25_000) continue;
      const eMid = (eLo + eHi) / 2;
      if (eMid > 300_000) continue; // implausible base for a single role
      if (eHi / eLo > 4) continue; // mixed-unit / bad-parse noise (ratio gate)
      const lo = r.salary_min, hi = r.salary_max || r.salary_min;
      if (!lo || lo <= 0) continue;
      if (seen.has(r.company)) continue; // one card per company for variety
      seen.add(r.company);
      if (r.multi_market === true || isMultiCountry(r.location, r.city)) continue; // one card = one market
      const place = resolvePlace(r.city || r.location, r.country, r.currency);
      out.push({
        company: r.company, slug: slugify(r.company),
        role: r.role_family || "Role", city: place.city || place.country || "Remote",
        country: place.country ?? null,
        currency: (r.currency || "EUR").toUpperCase(),
        amount: Math.round((lo + (hi || lo)) / 2),
        postedAt: r.posted_at || null,
      });
      if (out.length >= 6) break;
    }
    return out;
  },
  ["trueline-recent-v7"],
  { revalidate: 1800 }
);
// Entities that exist in the data at all (>= threshold ACTIVE postings), even
// if their salary data is currently gated. Used so legit markets resolve to a
// designed empty state instead of a hard 404.
const PRESENCE = 8;
async function activeNames(kind: "city" | "country"): Promise<string[]> {
  const rows = await getData();
  const c = new Map<string, number>();
  for (const r of rows) {
    const k = kind === "city" ? r.city : r.country;
    if (k) c.set(k, (c.get(k) || 0) + 1);
  }
  return [...c.entries()].filter(([, n]) => n >= PRESENCE).map(([k]) => k);
}

async function _roleFromSlug(slug: string): Promise<string | null> {
  const rows = await getData();
  const roles = [...new Set(rows.map((r) => r.roleFamily))];
  return roles.find((r) => slugify(r) === slug) || null;
}
async function _cityFromSlug(slug: string): Promise<string | null> {
  return (await activeNames("city")).find((c) => slugify(c) === slug) || null;
}
async function _countryFromSlug(slug: string): Promise<string | null> {
  return (await activeNames("country")).find((c) => slugify(c) === slug) || null;
}

// ---------------------------------------------------------------------------
// Ranked helpers (companies / cities / countries) with gates
// ---------------------------------------------------------------------------
export interface RankRow { key: string; label: string; slug: string; value: number; n: number; country?: string | null; }

function rankCompaniesBy(rows: Posting[], pred: (p: Posting) => boolean, gate = N_COMPANY): RankRow[] {
  const m = new Map<string, number[]>();
  for (const r of usable(rows).filter(pred)) {
    if (ANON_EMPLOYERS.has(r.company)) continue;
    const a = m.get(r.company) || []; a.push(r.annual); m.set(r.company, a);
  }
  return [...m.entries()].filter(([, v]) => v.length >= gate)
    .map(([company, v]) => ({ key: company, label: company, slug: slugify(company), value: median(v), n: v.length }))
    .sort((a, b) => b.value - a.value);
}
function rankCitiesBy(rows: Posting[], pred: (p: Posting) => boolean, gate = N_MEDIAN): RankRow[] {
  const m = new Map<string, number[]>();
  // Home country per city, so every city row can carry a flag.
  const cc = new Map<string, Map<string, number>>();
  for (const r of usable(rows).filter(pred)) {
    if (!r.city) continue;
    const a = m.get(r.city) || []; a.push(r.annual); m.set(r.city, a);
    if (r.country) {
      const t = cc.get(r.city) || new Map<string, number>();
      t.set(r.country, (t.get(r.country) || 0) + 1); cc.set(r.city, t);
    }
  }
  const homeCountry = (city: string) =>
    [...(cc.get(city)?.entries() ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return [...m.entries()].filter(([, v]) => v.length >= gate)
    .map(([city, v]) => ({ key: city, label: city, slug: slugify(city), value: median(v), n: v.length, country: homeCountry(city) }))
    .sort((a, b) => b.value - a.value);
}
function rankCountriesBy(rows: Posting[], pred: (p: Posting) => boolean, gate = N_MEDIAN): RankRow[] {
  const m = new Map<string, number[]>();
  for (const r of usable(rows).filter(pred)) {
    if (!r.country) continue;
    const a = m.get(r.country) || []; a.push(r.annual); m.set(r.country, a);
  }
  return [...m.entries()].filter(([, v]) => v.length >= gate)
    .map(([country, v]) => ({ key: country, label: country, slug: slugify(country), value: median(v), n: v.length }))
    .sort((a, b) => b.value - a.value);
}

// ---------------------------------------------------------------------------
// Leaderboards
// ---------------------------------------------------------------------------
export interface Leaderboards {
  topCompanies: RankRow[];
  bySector: { sector: Sector; rows: RankRow[] }[];
  byRole: { role: string; rows: RankRow[] }[];
  // Own-board ads posted in the last 90 days: shown = stating pay, of = all.
  bestDisclosure: { company: string; slug: string; pct: number; shown: number; of: number; hasPage: boolean }[];
  roles: string[];
}

const _getLeaderboards = async (): Promise<Leaderboards> => {
  const rows = await getData();
  const roles = await getRoleFamilies();
  // Companies that actually have a detail page (clear the board's 3-salaried
  // gate). Transparency ranks by active-ad count, which can include companies
  // with no usable median (e.g. USD-only pay) — those must not link to a 404.
  const pageSlugs = new Set((await getCompaniesBoard()).map((c) => c.slug));

  const topCompanies = rankCompaniesBy(rows, () => true).slice(0, 20);

  const bySector = (["AI", "Fintech", "Devtools", "SaaS", "Consumer", "Health", "Security", "Mobility"] as Sector[])
    .map((sector) => ({ sector, rows: rankCompaniesBy(rows, (p) => p.sector === sector).slice(0, 8) }))
    .filter((s) => s.rows.length > 0);

  const byRole = roles
    .map((role) => ({ role, rows: rankCompaniesBy(rows, (p) => p.roleFamily === role).slice(0, 8) }))
    .filter((r) => r.rows.length > 0);

  // Best disclosure — companies with a meaningful number of active ads.
  const activeByCompany = new Map<string, Posting[]>();
  for (const r of rows) { const a = activeByCompany.get(r.company) || []; a.push(r); activeByCompany.set(r.company, a); }
  // Most transparent: share of the company's OWN-board ads posted in the last
  // 90 days that state pay. Sorted on the exact share (not the rounded %, so
  // 99.6% can't tie with 100%), then by sample size, so a 48-ad 100% outranks
  // a 10-ad 100%. Undated ads are left out: we can't place them in the window.
  const since90 = Date.now() - 90 * 864e5;
  const bestDisclosure = [...activeByCompany.entries()]
    .filter(([company]) => !ANON_EMPLOYERS.has(company))
    .map(([company, v]) => {
      const recent = v.filter((p) => p.fullFeed && p.dateMs >= since90);
      return { company, of: recent.length, shown: recent.filter((p) => p.disclosed).length };
    })
    .filter((c) => c.of >= 10)
    .sort((a, b) => b.shown / b.of - a.shown / a.of || b.of - a.of)
    .slice(0, 15)
    .map((c) => ({
      company: c.company, slug: slugify(c.company), shown: c.shown, of: c.of,
      pct: Math.round((c.shown / c.of) * 100), hasPage: pageSlugs.has(slugify(c.company)),
    }));

  return { topCompanies, bySector, byRole, bestDisclosure, roles };
};

// Countries ranked for a given role (leaderboard "which countries pay most").
async function _countriesForRole(role: string): Promise<RankRow[]> {
  const rows = await getData();
  return rankCountriesBy(rows, (p) => p.roleFamily === role);
}

// Country leaderboard — median base (gated n>=8) + transparency % (disclosed of
// tracked, at country level) + flag code. Sorted by median. All live-derived.
export interface CountryRank { country: string; code: string | null; median: number; n: number; disclosurePct: number | null; disclosureBase: number; trackedN: number }
const _getCountryLeaderboard = async (): Promise<CountryRank[]> => {
  const rows = await getData();
  const byCountry = new Map<string, Posting[]>();
  for (const r of rows) { if (!r.country) continue; const a = byCountry.get(r.country) || []; a.push(r); byCountry.set(r.country, a); }
  const out: CountryRank[] = [];
  for (const [country, rs] of byCountry) {
    const sal = rs.filter((p) => p.annual !== null) as (Posting & { annual: number })[];
    if (sal.length < N_MEDIAN) continue;
    const rate = disclosureRate(rs);
    out.push({
      country, code: iso2(country), median: Math.round(median(sal.map((r) => r.annual))),
      n: sal.length, trackedN: rs.length,
      disclosurePct: rate.pct, disclosureBase: rate.base,
    });
  }
  return out.sort((a, b) => b.median - a.median);
};

// ---------------------------------------------------------------------------
// Role hub
// ---------------------------------------------------------------------------
export interface RoleHub {
  role: string; slug: string;
  overall: Slice; trackedN: number; disclosedN: number;
  liveN: number; // open right now (the "latest postings" list), not the 12-month count
  byLevel: { level: Level; slice: Slice }[];
  topCities: RankRow[]; topCountries: RankRow[]; topCompanies: RankRow[];
  trend: Trend;
  dist: number[]; // sorted salaried annual base values, for the distribution curve
}
async function _getRoleHub(role: string): Promise<RoleHub> {
  const rows = await getData();
  const inRole = (p: Posting) => p.roleFamily === role;
  return {
    role, slug: slugify(role),
    overall: sliceOf(rows, inRole),
    trackedN: rows.filter(inRole).length,
    disclosedN: rows.filter((p) => inRole(p) && p.disclosed).length,
    liveN: rows.filter((p) => p.active && inRole(p)).length,
    // Level-sliced: only rows whose title carried a real seniority signal
    // (level_source='explicit'). Default-Mid rows are excluded so a level page
    // never counts an inferred level. The family overall (below) aggregates all.
    byLevel: LEVELS.map((level) => ({ level, slice: sliceOf(rows, (p) => inRole(p) && p.level === level && p.levelExplicit) })),
    topCities: rankCitiesBy(rows, inRole).slice(0, 10),
    topCountries: rankCountriesBy(rows, inRole).slice(0, 10),
    topCompanies: rankCompaniesBy(rows, inRole).slice(0, 10),
    trend: computeTrend(usable(rows).filter(inRole).map((p) => ({ dateMs: p.dateMs, value: p.annual })), Date.now()),
    dist: usable(rows).filter(inRole).map((p) => p.annual).sort((a, b) => a - b),
  };
}

// ---------------------------------------------------------------------------
// Role × level hub — one family at one seniority band. Same N_MEDIAN gate, so
// thin combinations render an honest empty state rather than an invented number.
// ---------------------------------------------------------------------------
export interface RoleLevelHub {
  role: string; slug: string; level: Level;
  overall: Slice; trackedN: number; disclosedN: number;
  topCountries: RankRow[]; topCompanies: RankRow[]; dist: number[];
  siblings: { level: Level; median: number | null; n: number; gated: boolean }[];
}
async function _getRoleLevelHub(role: string, level: Level): Promise<RoleLevelHub> {
  const rows = await getData();
  const match = (p: Posting) => p.roleFamily === role && p.level === level && p.levelExplicit;
  return {
    role, slug: slugify(role), level,
    overall: sliceOf(rows, match),
    trackedN: rows.filter(match).length,
    disclosedN: rows.filter((p) => match(p) && p.disclosed).length,
    topCountries: rankCountriesBy(rows, match).slice(0, 8),
    topCompanies: rankCompaniesBy(rows, match).slice(0, 8),
    dist: usable(rows).filter(match).map((p) => p.annual).sort((a, b) => a - b),
    siblings: LEVELS.map((l) => {
      const s = sliceOf(rows, (p) => p.roleFamily === role && p.level === l && p.levelExplicit);
      return { level: l, median: s.spread?.median ?? null, n: s.n, gated: s.gated };
    }),
  };
}

// Every role × level combination with its posting count and whether it clears
// the median gate — drives the sitemap (only gate-clearing pages are listed) and
// role-hub level links.
const _getRoleLevelIndex = async (): Promise<
  { role: string; level: Level; slug: string; levelSlug: string; n: number; hasMedian: boolean }[]
> => {
  const rows = await getData();
  const roles = [...new Set(usable(rows).map((r) => r.roleFamily))];
  const out: { role: string; level: Level; slug: string; levelSlug: string; n: number; hasMedian: boolean }[] = [];
  for (const role of roles) {
    for (const level of LEVELS) {
      const s = sliceOf(rows, (p) => p.roleFamily === role && p.level === level && p.levelExplicit);
      out.push({ role, level, slug: slugify(role), levelSlug: levelSlug(level), n: s.n, hasMedian: !s.gated });
    }
  }
  return out;
};

// ---------------------------------------------------------------------------
// Role × place (country or city) — one family in one market.
//
// A real, server-rendered page per combination (/roles/[role]/country/[c] and
// /roles/[role]/city/[c]). Publishes under the same N_MEDIAN gate as every
// other median; below it the page renders an honest empty state and is
// noindexed. "Other" is a bucket, not a role, so it never gets a role × place
// page. Only places that resolve to their own page (PRESENCE active ads) are
// eligible, so every link out of here lands on a real market page.
// ---------------------------------------------------------------------------
export type PlaceKind = "city" | "country";
export interface RolePlaceHub {
  role: string; slug: string; kind: PlaceKind; place: string; placeSlug: string;
  country: string | null; // home country for a city; the country itself for a country
  overall: Slice; trackedN: number; disclosedN: number;
  concentration: Concentration | null;
  topCompanies: RankRow[];
  byLevel: { level: Level; median: number | null; n: number }[];
  cities: RankRow[]; // role within cities of this country (country pages only)
  peers: RankRow[]; // same role, other places of the same kind, publishing only
  roleMedian: number | null; // this role across EMEA (n >= gate)
  placeMedian: number | null; // all roles in this place (n >= gate)
  latest: PostingVM[];
  board: { tracked: number; disclosed: number }; // complete employer feeds only
}

async function _getRolePlaceHub(role: string, kind: PlaceKind, place: string): Promise<RolePlaceHub> {
  const rows = await getData();
  const inPlace = (p: Posting) => (kind === "city" ? p.city === place : p.country === place);
  const match = (p: Posting) => p.roleFamily === role && inPlace(p);
  const overall = sliceOf(rows, match);
  const sal = usable(rows).filter(match);
  const all = rows.filter(match);

  let country: string | null = kind === "country" ? place : null;
  if (kind === "city") {
    const cc = new Map<string, number>();
    for (const p of rows) if (p.city === place && p.country) cc.set(p.country, (cc.get(p.country) || 0) + 1);
    country = [...cc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  const routable = new Set(await activeNames(kind));
  const inRole = (p: Posting) => p.roleFamily === role;
  const peers = (kind === "city" ? rankCitiesBy(rows, inRole) : rankCountriesBy(rows, inRole))
    .filter((r) => r.label !== place && routable.has(r.label)).slice(0, 8);
  const routableCities = new Set(await activeNames("city"));
  const cities = kind === "country"
    ? rankCitiesBy(rows, (p) => inRole(p) && p.country === place).filter((r) => routableCities.has(r.label)).slice(0, 8)
    : [];

  const roleSlice = sliceOf(rows, inRole);
  const placeSlice = sliceOf(rows, inPlace);

  return {
    role, slug: slugify(role), kind, place, placeSlug: slugify(place), country,
    overall, trackedN: all.length, disclosedN: all.filter((p) => p.disclosed).length,
    concentration: topCompanyShare(sal),
    topCompanies: rankCompaniesBy(rows, match).slice(0, 8),
    byLevel: LEVELS.map((level) => {
      const v = sal.filter((p) => p.level === level && p.levelExplicit).map((p) => p.annual);
      return { level, median: v.length >= N_MEDIAN ? Math.round(median(v)) : null, n: v.length };
    }),
    cities, peers,
    roleMedian: roleSlice.spread ? roleSlice.spread.median : null,
    placeMedian: placeSlice.spread ? placeSlice.spread.median : null,
    latest: latestFor(rows, match, 8),
    board: { tracked: all.filter((p) => p.fullFeed).length, disclosed: all.filter((p) => p.fullFeed && p.disclosed).length },
  };
}

/** Every role × routable place combination with ANY live ad, and whether it
 *  clears the median gate. Drives the sitemap (publishing only), the role
 *  page's market links, the HTML sitemap, and route resolution. */
export interface RolePlaceEntry { role: string; slug: string; kind: PlaceKind; place: string; placeSlug: string; n: number; trackedN: number; median: number | null; hasMedian: boolean }
const _getRolePlaceIndex = async (): Promise<RolePlaceEntry[]> => {
  const rows = await getData();
  const [cities, countries] = await Promise.all([activeNames("city"), activeNames("country")]);
  const okCity = new Set(cities), okCountry = new Set(countries);
  const acc = new Map<string, { role: string; kind: PlaceKind; place: string; tracked: number; vals: number[] }>();
  const add = (role: string, kind: PlaceKind, place: string, annual: number | null) => {
    const k = `${kind}|${role}|${place}`;
    const e = acc.get(k) || (acc.set(k, { role, kind, place, tracked: 0, vals: [] }), acc.get(k)!);
    e.tracked++; if (annual !== null) e.vals.push(annual);
  };
  for (const p of rows) {
    if (!p.roleFamily || p.roleFamily === "Other") continue;
    if (p.city && okCity.has(p.city)) add(p.roleFamily, "city", p.city, p.annual);
    if (p.country && okCountry.has(p.country)) add(p.roleFamily, "country", p.country, p.annual);
  }
  return [...acc.values()].map((e) => {
    const has = e.vals.length >= N_MEDIAN;
    return {
      role: e.role, slug: slugify(e.role), kind: e.kind, place: e.place, placeSlug: slugify(e.place),
      n: e.vals.length, trackedN: e.tracked, median: has ? Math.round(median(e.vals)) : null, hasMedian: has,
    };
  }).sort((a, b) => (b.median ?? 0) - (a.median ?? 0) || b.n - a.n);
};

/** Resolve a role × place URL. Null => 404 (unknown role/place, "Other", or
 *  no live ad at all in the combination — we don't mint empty pages). */
async function _resolveRolePlace(roleSlug: string, kind: PlaceKind, placeSlug: string): Promise<{ role: string; place: string } | null> {
  const role = await roleFromSlug(roleSlug);
  if (!role || role === "Other") return null;
  const place = kind === "city" ? await cityFromSlug(placeSlug) : await countryFromSlug(placeSlug);
  if (!place) return null;
  const rows = await getData();
  const any = rows.some((p) => p.roleFamily === role && (kind === "city" ? p.city === place : p.country === place));
  return any ? { role, place } : null;
}

// ---------------------------------------------------------------------------
// Location hubs (city + country)
// ---------------------------------------------------------------------------
export interface LocationHub {
  name: string; slug: string; kind: "city" | "country";
  overall: Slice; trackedN: number; disclosedN: number;
  byRole: RankRow[]; topPayers: RankRow[];
  rank: { pos: number; total: number } | null;
  trend: Trend;
}

async function _locationHub(name: string, kind: "city" | "country"): Promise<LocationHub> {
  const rows = await getData();
  const match = (p: Posting) => (kind === "city" ? p.city === name : p.country === name);
  const overall = sliceOf(rows, match);
  const trackedN = rows.filter(match).length;
  const disclosedN = rows.filter((p) => match(p) && p.disclosed).length;

  // Rank vs peer markets (only markets that clear the gate).
  const peers = kind === "city" ? rankCitiesBy(rows, () => true) : rankCountriesBy(rows, () => true);
  const idx = peers.findIndex((p) => p.label === name);
  const rank = idx >= 0 ? { pos: idx + 1, total: peers.length } : null;

  return {
    name, slug: slugify(name), kind,
    overall, trackedN, disclosedN,
    byRole: (() => {
      const m = new Map<string, number[]>();
      for (const r of usable(rows).filter(match)) { const a = m.get(r.roleFamily) || []; a.push(r.annual); m.set(r.roleFamily, a); }
      return [...m.entries()].filter(([, v]) => v.length >= N_MEDIAN)
        .map(([role, v]) => ({ key: role, label: role, slug: slugify(role), value: median(v), n: v.length }))
        .sort((a, b) => b.value - a.value);
    })(),
    topPayers: rankCompaniesBy(rows, match).slice(0, 10),
    rank,
    trend: computeTrend(usable(rows).filter(match).map((p) => ({ dateMs: p.dateMs, value: p.annual })), Date.now()),
  };
}
export const getCityHub = (name: string) => locationHub(name, "city");
export const getCountryHub = (name: string) => locationHub(name, "country");

// Country detail — everything the redesigned country page renders, all live.
// Cities in-country (gated), by-level, role distribution, neighbour comparison
// by median, and computed insight findings (dropped when they don't compute).
export interface CountryDetail {
  name: string; slug: string; code: string | null;
  median: number | null; n: number; trackedN: number; disclosurePct: number | null; disclosureBase: number;
  rolesBenchmarked: number; medianRank: number | null; total: number;
  companyCount: number;
  companies: RankRow[];
  cities: { city: string; slug: string; median: number; n: number }[];
  byLevel: { level: Level; median: number | null; n: number }[];
  roleDist: { role: string; n: number; pct: number }[];
  compare: { country: string; code: string | null; median: number; isSelf: boolean }[];
  insights: { icon: string; text: string }[];
  topRoles: { role: string; slug: string; median: number; n: number }[]; // gated, excl. "Other"
}
const _getCountryDetail = async (name: string): Promise<CountryDetail> => {
  const rows = await getData();
  const board = await getCountryLeaderboard();
  const inC = (p: Posting) => p.country === name;
  const all = rows.filter(inC);
  const sal = usable(rows).filter(inC);
  const self = board.find((c) => c.country === name);
  const rankIdx = board.findIndex((c) => c.country === name);
  const rate = disclosureRate(all);

  // Cities in-country (gated).
  const byCity = new Map<string, number[]>();
  for (const r of sal) { if (!r.city) continue; const a = byCity.get(r.city) || []; a.push(r.annual); byCity.set(r.city, a); }
  const cities = [...byCity.entries()].filter(([, v]) => v.length >= N_MEDIAN)
    .map(([city, v]) => ({ city, slug: slugify(city), median: Math.round(median(v)), n: v.length }))
    .sort((a, b) => b.median - a.median).slice(0, 8);

  // By level.
  const byLevel = LEVELS.map((level) => {
    const v = sal.filter((p) => p.level === level && p.levelExplicit).map((p) => p.annual);
    return { level, median: v.length >= N_MEDIAN ? Math.round(median(v)) : null, n: v.length };
  });

  // Role distribution (by tracked count).
  const roleCount = new Map<string, number>();
  for (const r of all) roleCount.set(r.roleFamily, (roleCount.get(r.roleFamily) || 0) + 1);
  const roleDist = [...roleCount.entries()].map(([role, n]) => ({ role, n, pct: all.length ? Math.round((n / all.length) * 100) : 0 }))
    .sort((a, b) => b.n - a.n);

  // Gated role families (roles benchmarked).
  const roleSal = new Map<string, number>();
  for (const r of sal) roleSal.set(r.roleFamily, (roleSal.get(r.roleFamily) || 0) + 1);
  const rolesBenchmarked = [...roleSal.values()].filter((n) => n >= N_MEDIAN).length;

  // Neighbour comparison: window of 5 around this country by median.
  let compare: CountryDetail["compare"] = [];
  if (rankIdx >= 0) {
    const start = Math.max(0, Math.min(rankIdx - 2, board.length - 5));
    compare = board.slice(start, start + 5).map((c) => ({ country: c.country, code: c.code, median: c.median, isSelf: c.country === name }));
  }

  // Computed insights (drop any that don't compute).
  const insights: { icon: string; text: string }[] = [];
  const natMed = self?.median ?? null;
  if (cities.length && natMed) {
    const top = cities[0];
    const d = Math.round(((top.median - natMed) / natMed) * 100);
    if (d > 0) insights.push({ icon: "pin", text: `${top.city} leads ${name} at ${eurFmt(top.median)}, ${d}% above the national median.` });
  }
  if (roleDist.length) {
    const topRole = roleDist.find((r) => r.role !== "Other") ?? roleDist[0];
    insights.push({ icon: "briefcase", text: `Most tracked roles are ${topRole.role} (${topRole.pct}% of postings).` });
  }
  {
    const compCount = new Map<string, number>();
    for (const r of all) compCount.set(r.company, (compCount.get(r.company) || 0) + 1);
    const top = [...compCount.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top && all.length) insights.push({ icon: "building", text: `${top[0]} accounts for ${Math.round((top[1] / all.length) * 100)}% of tracked postings here.` });
  }
  if (self && self.disclosurePct != null) {
    const ranked = board.filter((c) => c.disclosurePct != null).sort((a, b) => b.disclosurePct! - a.disclosurePct!);
    const tRank = ranked.findIndex((c) => c.country === name) + 1;
    insights.push({ icon: "shield", text: `${self.disclosurePct}% of ads on employers' own job boards disclose pay — #${tRank} of ${ranked.length} for transparency.` });
  }

  return {
    name, slug: slugify(name), code: iso2(name),
    median: self?.median ?? (sal.length >= N_MEDIAN ? Math.round(median(sal.map((r) => r.annual))) : null),
    n: sal.length, trackedN: all.length,
    disclosurePct: rate.pct, disclosureBase: rate.base,
    rolesBenchmarked, medianRank: rankIdx >= 0 ? rankIdx + 1 : null, total: board.length,
    companyCount: new Set(all.map((p) => p.company)).size,
    companies: rankCompaniesBy(rows, inC).slice(0, 8),
    cities, byLevel, roleDist, compare, insights,
    topRoles: (() => {
      const m = new Map<string, number[]>();
      for (const p of sal) { if (p.roleFamily === "Other") continue; const a = m.get(p.roleFamily) || []; a.push(p.annual); m.set(p.roleFamily, a); }
      return [...m.entries()].filter(([, v]) => v.length >= N_MEDIAN)
        .map(([role, v]) => ({ role, slug: slugify(role), median: Math.round(median(v)), n: v.length }))
        .sort((a, b) => b.median - a.median).slice(0, 10);
    })(),
  };
};

// City detail — everything the redesigned city page renders, all live.
export interface CityDetail {
  name: string; slug: string; country: string | null; code: string | null;
  median: number | null; n: number; trackedN: number; disclosurePct: number | null; disclosureBase: number; rolesBenchmarked: number;
  countryMedian: number | null; rankInCountry: { pos: number; total: number } | null;
  topRoles: { role: string; slug: string; median: number; n: number }[];
  topCompanies: RankRow[];
  history: { month: string; n: number; median: number }[];
  related: { city: string; slug: string; median: number; n: number; code: string | null; country: string | null }[];
}
const _getCityDetail = async (name: string): Promise<CityDetail> => {
  const rows = await getData();
  const inCity = (p: Posting) => p.city === name;
  const all = rows.filter(inCity);
  const sal = usable(rows).filter(inCity);
  // Home country = most common country among this city's postings.
  const cc = new Map<string, number>();
  for (const p of all) if (p.country) cc.set(p.country, (cc.get(p.country) || 0) + 1);
  const country = [...cc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const rate = disclosureRate(all);

  // Cities in the same country, by median (gated) — for rank + related tiles.
  const countrySal = country ? usable(rows).filter((p) => p.country === country) : [];
  const byCityInCountry = new Map<string, number[]>();
  for (const p of countrySal) { if (!p.city) continue; const a = byCityInCountry.get(p.city) || []; a.push(p.annual); byCityInCountry.set(p.city, a); }
  const rankedCities = [...byCityInCountry.entries()].filter(([, v]) => v.length >= N_MEDIAN)
    .map(([city, v]) => ({ city, slug: slugify(city), median: Math.round(median(v)), n: v.length, code: iso2(country), country }))
    .sort((a, b) => b.median - a.median);
  const posIdx = rankedCities.findIndex((c) => c.city === name);
  const rankInCountry = posIdx >= 0 ? { pos: posIdx + 1, total: rankedCities.length } : null;
  const countryMedian = countrySal.length >= N_MEDIAN ? Math.round(median(countrySal.map((p) => p.annual))) : null;
  const related = rankedCities.filter((c) => c.city !== name).slice(0, 4);

  // Top roles (gated) in this city.
  const byRole = new Map<string, number[]>();
  for (const p of sal) { const a = byRole.get(p.roleFamily) || []; a.push(p.annual); byRole.set(p.roleFamily, a); }
  const topRoles = [...byRole.entries()].filter(([, v]) => v.length >= N_MEDIAN)
    .map(([role, v]) => ({ role, slug: slugify(role), median: Math.round(median(v)), n: v.length }))
    .sort((a, b) => b.median - a.median).slice(0, 10);
  const rolesBenchmarked = topRoles.length;

  // Monthly history (gated).
  const byMonth = new Map<string, number[]>();
  for (const p of sal) { if (!p.dateMs) continue; const d = new Date(p.dateMs); const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; const a = byMonth.get(k) || []; a.push(p.annual); byMonth.set(k, a); }
  let history = [...byMonth.entries()].filter(([, v]) => v.length >= 3).map(([month, v]) => ({ month, n: v.length, median: Math.round(median(v)) })).sort((a, b) => a.month.localeCompare(b.month));
  if (history.length < 2) history = [];

  return {
    name, slug: slugify(name), country, code: iso2(country),
    median: sal.length >= N_MEDIAN ? Math.round(median(sal.map((p) => p.annual))) : null,
    n: sal.length, trackedN: all.length, disclosurePct: rate.pct, disclosureBase: rate.base,
    rolesBenchmarked, countryMedian, rankInCountry, topRoles,
    topCompanies: rankCompaniesBy(rows, inCity).slice(0, 8), history, related,
  };
};

// ---------------------------------------------------------------------------
// Company detail (upgraded)
// ---------------------------------------------------------------------------
// Superseded by PostingVM (lib/postings) — kept only for any caller that still
// imports the name.
export interface LatestPosting {
  title: string; city: string; lo: number; hi: number; postedAt: string | null; url: string | null;
}
export interface PeerStat { company: string; slug: string; payScore: number; midpoint: number; disclosurePct: number | null; }
export interface CompanyDetail extends CompanyStat {
  // EVERY family the company has ACTIVE postings in — not only the ones with a
  // usable salary. activeN is the honest "how many roles are open here" count;
  // salariedN is how many of those disclosed pay we trust; companyMedian is
  // null until salariedN clears the 3-posting company gate.
  roles: {
    role: string; slug: string;
    companyMedian: number | null; companyN: number; salariedN: number; activeN: number;
    sectorMedian: number | null;
  }[];
  similar: { company: string; slug: string; midpoint: number; sector: Sector }[];
  latest: PostingVM[];
  careersUrl: string | null;
  peers: PeerStat[];                         // 2 nearest sector peers by Pay Score
  sectorPeers: { company: string; slug: string; payScore: number }[]; // whole sector, for the distribution dot
  history: { month: string; n: number; median: number }[];           // monthly buckets, gated
  markets: { country: string; postings: number; salaried: number; median: number | null }[]; // where they hire
  offices: { city: string; lat: number; lon: number; n: number }[];        // office-city dots
  // Non-EMEA countries named in this company's MULTI-MARKET postings (an ad
  // listing e.g. "London; Sunnyvale"). We only store EMEA postings, so this is
  // the only in-corpus evidence that an employer also hires outside EMEA — it
  // is presented as "also operates in", never as a market we benchmark.
  alsoOperates: string[];
  postingsByCountry: Record<string, PostingVM[]>; // company x country live ads
}

function careersUrl(ats: string, token: string): string {
  switch (ats) {
    case "greenhouse": return `https://boards.greenhouse.io/${token}`;
    case "lever": return `https://jobs.lever.co/${token}`;
    case "ashby": return `https://jobs.ashbyhq.com/${token}`;
    case "smartrecruiters": return `https://jobs.smartrecruiters.com/${token}`;
    case "recruitee": return `https://${token}.recruitee.com`;
    case "teamtailor": return `https://${token}.teamtailor.com/jobs`;
    default: return "";
  }
}

async function _getCompanyBySlug(slug: string): Promise<CompanyDetail | null> {
  const board = await getCompaniesBoard();
  const stat = board.find((c) => c.slug === slug);
  if (!stat) return null;
  const rows = await getData();

  // Sector median per role (peers in same sector).
  const sectorRole = new Map<string, number[]>();
  for (const r of usable(rows).filter((p) => p.sector === stat.sector)) {
    const a = sectorRole.get(r.roleFamily) || []; a.push(r.annual); sectorRole.set(r.roleFamily, a);
  }
  // Built from ALL active postings, not just the salaried ones. Keying off
  // usable() made a company look like it hired for 3 families when it had ads
  // open in 12 — OpenAI showed 3 of its 12. Salaried counts ride alongside.
  const companyActive = new Map<string, { all: number; sal: number[] }>();
  for (const r of rows) {
    if (r.company !== stat.company) continue;
    const g = companyActive.get(r.roleFamily) || { all: 0, sal: [] };
    g.all++; if (r.annual != null) g.sal.push(r.annual);
    companyActive.set(r.roleFamily, g);
  }
  const roles = [...companyActive.entries()]
    .map(([role, g]) => {
      const sec = sectorRole.get(role) || [];
      return {
        role, slug: slugify(role),
        companyMedian: g.sal.length >= N_COMPANY ? median(g.sal) : null,
        companyN: g.sal.length,      // kept for callers that mean "salaried n"
        salariedN: g.sal.length,
        activeN: g.all,
        sectorMedian: sec.length >= N_MEDIAN ? median(sec) : null,
      };
    })
    .sort((a, b) => b.activeN - a.activeN || b.salariedN - a.salariedN);

  // Similar companies = same sector, nearest midpoint.
  const similar = board
    .filter((c) => c.sector === stat.sector && c.company !== stat.company)
    .map((c) => ({ company: c.company, slug: c.slug, midpoint: c.midpoint, sector: c.sector, d: Math.abs(c.midpoint - stat.midpoint) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map(({ d, ...c }) => c);

  // Sector cohort (for the distribution dot) + 2 nearest peers by Pay Score.
  const inSector = board.filter((c) => c.sector === stat.sector);
  const sectorPeers = inSector
    .map((c) => ({ company: c.company, slug: c.slug, payScore: c.payScore }))
    .sort((a, b) => b.payScore - a.payScore);
  const peers: PeerStat[] = inSector
    .filter((c) => c.slug !== stat.slug)
    .map((c) => ({ company: c.company, slug: c.slug, payScore: c.payScore, midpoint: c.midpoint, disclosurePct: c.disclosurePct, d: Math.abs(c.payScore - stat.payScore) }))
    .sort((a, b) => a.d - b.d || b.midpoint - a.midpoint)
    .slice(0, 2)
    .map(({ d, ...p }) => p);

  // Salary history: monthly buckets from posted_at. Only surfaced once there
  // are >=2 months each with a real sample (>=3), else gated to "not enough".
  const byMonth = new Map<string, number[]>();
  for (const p of usable(rows).filter((p) => p.company === stat.company && p.dateMs > 0)) {
    const d = new Date(p.dateMs);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const a = byMonth.get(key) || []; a.push(p.annual); byMonth.set(key, a);
  }
  let history = [...byMonth.entries()]
    .filter(([, v]) => v.length >= 3)
    .map(([month, v]) => ({ month, n: v.length, median: Math.round(median(v)) }))
    .sort((a, b) => a.month.localeCompare(b.month));
  if (history.length < 2) history = [];

  // Where they hire: active postings per country (median where salaried n>=3),
  // and office-city dots for the map.
  const compAll = rows.filter((p) => p.company === stat.company);
  const mByCountry = new Map<string, { all: number; sal: number[] }>();
  for (const p of compAll) {
    if (!p.country) continue;
    const g = mByCountry.get(p.country) || { all: 0, sal: [] };
    g.all++; if (p.annual != null) g.sal.push(p.annual);
    mByCountry.set(p.country, g);
  }
  const markets = [...mByCountry.entries()]
    .map(([country, g]) => ({
      country, postings: g.all, salaried: g.sal.length,
      median: g.sal.length >= N_COMPANY ? Math.round(median(g.sal)) : null,
    }))
    .sort((a, b) => b.postings - a.postings);

  // Company x country live ads, for the company-specific country view.
  const postingsByCountry: Record<string, PostingVM[]> = {};
  for (const p of compAll) {
    if (!p.active || !p.country) continue;
    (postingsByCountry[p.country] ||= []).push(toVM(p));
  }
  for (const k of Object.keys(postingsByCountry)) {
    postingsByCountry[k] = dedupe(sortPostings(postingsByCountry[k], "new")).slice(0, 8);
  }
  const { CITY_COORDS } = await import("./cityCoords");
  const cityCount = new Map<string, number>();
  for (const p of compAll) if (p.city) cityCount.set(p.city, (cityCount.get(p.city) || 0) + 1);
  const offices = [...cityCount.entries()]
    .filter(([c]) => CITY_COORDS[c])
    .map(([city, n]) => ({ city, lat: CITY_COORDS[city][0], lon: CITY_COORDS[city][1], n }))
    .sort((a, b) => b.n - a.n).slice(0, 12);

  // Latest SALARIED ads, straight off the cached rows — same trust gates as the
  // medians, and one fewer Supabase round-trip than the old dedicated query.
  const latest = dedupe(sortPostings(compAll.filter((p) => p.active && p.annual != null).map(toVM), "new")).slice(0, 8);

  // Careers link (the only thing here that still needs a query).
  let careers: string | null = null;
  const sb = getSupabase();
  if (sb) {
    const { data } = await sb.from("companies").select("ats,token").eq("name", stat.company).limit(1);
    const m = data?.[0] as any;
    if (m?.ats && m?.token) careers = careersUrl(m.ats, m.token) || null;
  }

  const alsoOperates = await getAlsoOperates(stat.company);
  return {
    ...stat, roles, similar, latest, careersUrl: careers, peers, sectorPeers, history,
    markets, offices, alsoOperates, postingsByCountry,
  };
}

async function _getAllCompanySlugs(): Promise<string[]> {
  return (await getCompaniesBoard()).map((c) => c.slug);
}

// ---------------------------------------------------------------------------
// Compare — side-by-side company stats + median by role.
// ---------------------------------------------------------------------------
export interface CompareCompany {
  company: string; slug: string; sector: Sector; payScore: number;
  disclosurePct: number | null; midpoint: number; sectorRank: number; sectorTotal: number;
  roleMedians: Record<string, number>;
}
async function _getCompare(slugs: string[]): Promise<CompareCompany[]> {
  const board = await getCompaniesBoard();
  const rows = usable(await getData());
  const out: CompareCompany[] = [];
  for (const slug of slugs.slice(0, 3)) {
    const stat = board.find((c) => c.slug === slug);
    if (!stat || out.some((o) => o.slug === slug)) continue;
    const byRole = new Map<string, number[]>();
    for (const r of rows) {
      if (r.company !== stat.company) continue;
      const a = byRole.get(r.roleFamily) || []; a.push(r.annual); byRole.set(r.roleFamily, a);
    }
    const roleMedians: Record<string, number> = {};
    for (const [role, v] of byRole.entries()) if (v.length >= N_COMPANY) roleMedians[role] = Math.round(median(v));
    out.push({
      company: stat.company, slug: stat.slug, sector: stat.sector, payScore: stat.payScore,
      disclosurePct: stat.disclosurePct, midpoint: stat.midpoint,
      sectorRank: stat.sectorRank, sectorTotal: stat.sectorTotal, roleMedians,
    });
  }
  return out;
}

// Compare by role — one role across 2–3 companies ("Wise vs Monzo for Data
// Engineer"). Median and range publish at the company gate (n >= 3 salaried
// ads in the 12-month window), else the cell says "not enough yet". The
// postings are the company's OPEN salaried ads for that role.
export interface CompareRoleCell {
  company: string; slug: string;
  n: number; median: number | null; lo: number | null; hi: number | null;
  postings: PostingVM[]; openSalaried: number;
}
async function _getCompareRole(companies: { company: string; slug: string }[], role: string): Promise<CompareRoleCell[]> {
  const rows = await getData();
  return companies.map(({ company, slug }) => {
    const mine = (p: Posting) => p.company === company && p.roleFamily === role && p.annual !== null;
    const vals = usable(rows).filter(mine).map((p) => p.annual).sort((a, b) => a - b);
    const ok = vals.length >= N_COMPANY;
    return {
      company, slug, n: vals.length,
      median: ok ? Math.round(median(vals)) : null,
      lo: ok ? vals[0] : null, hi: ok ? vals[vals.length - 1] : null,
      postings: latestFor(rows, mine, 6),
      openSalaried: rows.filter((p) => p.active && mine(p)).length,
    };
  });
}

// "Where you stand" for a signed-in visitor's saved salary: the percentile of
// their base among ADVERTISED bases for the same role, in their country when
// that slice clears the median gate, else across Europe. Computed for them
// only (their account page); the saved salary itself never enters any figure.
export interface Standing { scope: "country" | "europe"; place: string; role: string; n: number; percentile: number; median: number }
export async function standingFor(role: string, country: string | null, base: number): Promise<Standing | null> {
  const rows = usable(await getData()).filter((p) => p.roleFamily === role);
  const inCountry = country ? rows.filter((p) => p.country === country) : [];
  const pick = inCountry.length >= N_MEDIAN ? { scope: "country" as const, place: country!, vals: inCountry } : rows.length >= N_MEDIAN ? { scope: "europe" as const, place: "Europe", vals: rows } : null;
  if (!pick) return null;
  const vals = pick.vals.map((p) => p.annual);
  return { scope: pick.scope, place: pick.place, role, n: vals.length, percentile: percentileRank(vals, base), median: Math.round(median(vals)) };
}

// ---------------------------------------------------------------------------
// City map data — salaried count + median per city (for the EMEA bubble map).
// ---------------------------------------------------------------------------
export interface MapCity { city: string; slug: string; n: number; median: number; lat: number; lon: number; concentration: Concentration | null; country: string | null; }
const _getCityMapData = async (): Promise<{ cities: MapCity[]; emeaMedian: number }> => {
  const { CITY_COORDS } = await import("./cityCoords");
  const rows = usable(await getData());
  const byCity = new Map<string, (Posting & { annual: number })[]>();
  for (const r of rows) {
    if (!r.city) continue;
    const a = byCity.get(r.city) || []; a.push(r); byCity.set(r.city, a);
  }
  const emeaMedian = rows.length ? median(rows.map((r) => r.annual)) : 0;
  const cities: MapCity[] = [];
  for (const [city, rs] of byCity.entries()) {
    const coords = CITY_COORDS[city];
    if (!coords || rs.length < 5) continue; // need coords + a real sample
    const cc = new Map<string, number>();
    for (const r of rs) if (r.country) cc.set(r.country, (cc.get(r.country) || 0) + 1);
    const country = [...cc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    cities.push({
      city, slug: slugify(city), n: rs.length, median: Math.round(median(rs.map((r) => r.annual))),
      lat: coords[0], lon: coords[1], concentration: topCompanyShare(rs), country,
    });
  }
  cities.sort((a, b) => b.n - a.n);
  return { cities, emeaMedian: Math.round(emeaMedian) };
};

// ---------------------------------------------------------------------------
// Home hero composition — live figures for the four right-column cards. Pure
// derivation over the already-cached getData() rows (no new query / Supabase
// call): EMEA median + a monthly spark + trend, the top-paying city, and the
// most in-demand role with a posting-volume delta. Any card whose gate isn't
// met comes back null so the UI can drop it rather than invent a number.
// ---------------------------------------------------------------------------
export interface HomeComposition {
  emeaMedian: number;
  salaried: number; // usable salaried postings behind the EMEA median
  spark: number[]; // chronological monthly medians (n>=8 each), for the sparkline
  topCity: { city: string; slug: string; median: number; n: number; country: string | null } | null;
  inDemandRole: { name: string; slug: string; activeN: number } | null;
}
const _getHomeComposition = async (): Promise<HomeComposition> => {
  const all = await getData();
  const u = usable(all);
  const emeaMedian = u.length ? Math.round(median(u.map((r) => r.annual))) : 0;

  // Monthly medians for the sparkline. active-posting posted_at skews hard to
  // the current month (older ads get filled), so only months that clear the
  // n>=8 median gate are trustworthy — thin months would make the line noise.
  const byMonth = new Map<string, number[]>();
  for (const r of u) {
    if (!r.dateMs) continue;
    const d = new Date(r.dateMs);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const a = byMonth.get(key) || []; a.push(r.annual); byMonth.set(key, a);
  }
  const spark = [...byMonth.entries()]
    .filter(([, v]) => v.length >= N_MEDIAN)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-8)
    .map(([, v]) => Math.round(median(v)));

  // Top-paying city — gated at N_MEDIAN and, like the rest of the site, skips
  // single-employer-concentrated markets (e.g. Cardiff = mostly Monzo) so the
  // headline isn't one company's band masquerading as a city rate.
  const byCity = new Map<string, (Posting & { annual: number })[]>();
  for (const r of u) { if (!r.city) continue; const a = byCity.get(r.city) || []; a.push(r); byCity.set(r.city, a); }
  let topCity: HomeComposition["topCity"] = null;
  for (const [city, rs] of byCity) {
    if (rs.length < N_MEDIAN) continue;
    const conc = topCompanyShare(rs);
    if (conc && conc.share > 0.6) continue;
    const med = Math.round(median(rs.map((r) => r.annual)));
    if (!topCity || med > topCity.median) {
      const cc = new Map<string, number>();
      for (const r of rs) if (r.country) cc.set(r.country, (cc.get(r.country) || 0) + 1);
      const country = [...cc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      topCity = { city, slug: slugify(city), median: med, n: rs.length, country };
    }
  }

  // Most in-demand role by active posting volume. We deliberately show the live
  // open-role count rather than a quarter-over-quarter delta: posted_at is too
  // sparse in the prior window to make a QoQ % trustworthy.
  const roleActive = new Map<string, Posting[]>();
  for (const r of all) {
    if (!r.roleFamily || r.roleFamily === "Other") continue;
    const a = roleActive.get(r.roleFamily) || []; a.push(r); roleActive.set(r.roleFamily, a);
  }
  let inDemandRole: HomeComposition["inDemandRole"] = null;
  for (const [name, rs] of roleActive) {
    if (!inDemandRole || rs.length > inDemandRole.activeN) {
      inDemandRole = { name, slug: slugify(name), activeN: rs.length };
    }
  }

  return { emeaMedian, salaried: u.length, spark, topCity, inDemandRole };
};

// Hero country stat band — median base for a fixed reference slice (Software
// Engineer, Mid level) per country, gated at N_MEDIAN, top few by median. Live
// data only; no delta unless we can compute one from stored history (we can't
// reliably at this slice granularity, so it's omitted rather than invented).
export interface HeroBandCell { country: string; code: string | null; median: number; n: number }
export interface HeroBand { role: string; level: string; cells: HeroBandCell[] }
// level omitted => all levels (needed to clear the n>=8 gate for enough countries
// to fill the band; a single narrow level rarely has 5 gated markets).
const _getHeroBand = async (role = "Software Engineer", level?: Level, top = 5): Promise<HeroBand> => {
  const rows = usable(await getData()).filter((p) => p.roleFamily === role && (!level || (p.level === level && p.levelExplicit)) && p.country);
  const byCountry = new Map<string, number[]>();
  for (const r of rows) { const a = byCountry.get(r.country!) || []; a.push(r.annual); byCountry.set(r.country!, a); }
  const cells: HeroBandCell[] = [...byCountry.entries()]
    .filter(([, v]) => v.length >= N_MEDIAN)
    .map(([country, v]) => ({ country, code: iso2(country), median: Math.round(median(v)), n: v.length }))
    .sort((a, b) => b.median - a.median)
    .slice(0, top);
  return { role, level: level ?? "All levels", cells };
};

// Featured role for the country-spotlight band. Rotates every 3 days,
// deterministically from the date, across roles that have >=5 gated countries
// (so the band always has enough cells to fill). No manual curation — it stays
// fresh on its own. Same input on the same day => same pick (stable SSR).
export function pickSpotlightRole(europe: EuropePayData, nowMs = Date.now()): string {
  // "Other" is an unclassified bucket, not a role family — never spotlight it.
  const eligible = europe.roles
    .filter((r) => r !== "Other")
    .filter((r) => (europe.data[r]?.countries.filter((c) => c.median != null).length ?? 0) >= 5)
    .sort();
  if (eligible.length === 0) return "Software Engineer";
  const bucket = Math.floor(nowMs / (3 * 864e5)); // 3-day buckets since epoch
  return eligible[bucket % eligible.length];
}

// "This week on SalaryRadar" — 3 live-computed cards over postings from the last
// 7 days (by posted_at). All gated; any card is null when nothing clears its
// gate. Nothing hand-written.
export interface WeeklyTrends {
  windowDays: number;
  topRole: { role: string; slug: string; median: number; n: number } | null;      // highest median, n>=8
  topCompany: { company: string; slug: string; median: number; n: number } | null; // highest median, n>=3
  mover: { role: string; slug: string; n: number } | null;                          // most new postings
}
const _getWeeklyTrends = async (): Promise<WeeklyTrends> => {
  const all = await getData();
  const since = Date.now() - 7 * 864e5;
  const recentAll = all.filter((r) => r.dateMs && r.dateMs >= since);
  const recent = usable(recentAll);

  const byRole = new Map<string, number[]>();
  for (const r of recent) { if (r.roleFamily === "Other") continue; const a = byRole.get(r.roleFamily) || []; a.push(r.annual); byRole.set(r.roleFamily, a); }
  let topRole: WeeklyTrends["topRole"] = null;
  for (const [role, v] of byRole) { if (v.length < N_MEDIAN) continue; const m = Math.round(median(v)); if (!topRole || m > topRole.median) topRole = { role, slug: slugify(role), median: m, n: v.length }; }

  const byCo = new Map<string, number[]>();
  for (const r of recent) { if (ANON_EMPLOYERS.has(r.company)) continue; const a = byCo.get(r.company) || []; a.push(r.annual); byCo.set(r.company, a); }
  let topCompany: WeeklyTrends["topCompany"] = null;
  for (const [company, v] of byCo) { if (v.length < N_COMPANY) continue; const m = Math.round(median(v)); if (!topCompany || m > topCompany.median) topCompany = { company, slug: slugify(company), median: m, n: v.length }; }

  // Mover = role with the most NEW postings (all, not just salaried) this window.
  const counts = new Map<string, number>();
  for (const r of recentAll) { if (r.roleFamily === "Other") continue; counts.set(r.roleFamily, (counts.get(r.roleFamily) || 0) + 1); }
  let mover: WeeklyTrends["mover"] = null;
  for (const [role, n] of counts) { if (n >= N_MEDIAN && (!mover || n > mover.n)) mover = { role, slug: slugify(role), n }; }

  return { windowDays: 7, topRole, topCompany, mover };
};

// Map insight finding — the top-paying country for a role vs the EMEA median,
// computed from the pay data (no hand-written copy). The flagship #1 slot needs
// n>=N_FLAGSHIP (deeper than the standard median gate) so a thin sample can't
// headline as the top payer; below that we feature the highest-median country
// that does clear it. Also skips concentration-gated single-employer markets.
export interface CountryFinding { country: string; slug: string; median: number; deltaPct: number; n: number }
export function topCountryFinding(rp: RolePay): CountryFinding | null {
  const eligible = rp.countries
    .filter((c) => c.median != null && c.n >= N_FLAGSHIP && !(c.concentration && c.concentration.share > 0.6))
    .sort((a, b) => b.median! - a.median!);
  const top = eligible[0];
  if (!top || !rp.emeaMedian) return null;
  return {
    country: top.country, slug: slugify(top.country), median: top.median!,
    deltaPct: Math.round(((top.median! - rp.emeaMedian) / rp.emeaMedian) * 100), n: top.n,
  };
}

// ---------------------------------------------------------------------------
// Sectors present (for the board chips)
// ---------------------------------------------------------------------------
// Every sector that has any tracked posting (not just companies that clear the
// board's 3-posting gate), so sector filters show the full set, sorted.
const _getSectors = async (): Promise<Sector[]> => {
  const rows = await getData();
  return [...new Set(rows.map((r) => r.sector))].filter((s) => s !== "Other").sort() as Sector[];
};

// ---------------------------------------------------------------------------
// Home search (kept from v1, adapted to the new model)
// ---------------------------------------------------------------------------
const fetchApprovedSubmissions = unstable_cache(
  async () => {
    const sb = getSupabase();
    if (!sb) return [] as any[];
    const { data } = await sb
      .from("submissions")
      .select("role_family,level,company,city,base_eur")
      .eq("status", "approved");
    return data || [];
  },
  ["trueline-approved"],
  { revalidate: 3600 }
);

const _getFilterOptions = async () => {
  const [roles, cities] = await Promise.all([getRoleFamilies(), getCityList()]);
  return { roles, cities: cities.map((c) => ({ key: c.city, label: c.city, n: c.n })) };
};

export interface SearchResult {
  enough: boolean; n: number; role: string; level: string; city: string;
  spread: Spread | null; advertisedN: number; verifiedN: number;
  verifiedMedian: number | null; // median of approved submissions, only when n >= 3
  base: number | null; basePercentile: number | null; baseDelta: number | null;
  topPayers: { company: string; slug: string; midpoint: number; n: number }[];
  acrossCities: { city: string; cityKey: string; median: number; n: number }[];
}

const N_VERIFIED = 3;

async function _searchSalaries(p: {
  role?: string; level?: string; city?: string; base?: number;
}): Promise<SearchResult> {
  const rows = await getData();
  const role = p.role && p.role !== "Any" ? p.role : "Any";
  const level = p.level && p.level !== "Any" ? p.level : "Any";
  const city = p.city && p.city !== "Any" ? p.city : "Any";
  const cityL = city.toLowerCase();

  const roleLevel = (r: Posting) =>
    (role === "Any" || r.roleFamily === role) && (level === "Any" || (r.level === level && r.levelExplicit));
  const mainPred = (r: Posting) => roleLevel(r) && (city === "Any" || (r.city || "").toLowerCase() === cityL);

  const values = usable(rows).filter(mainPred).map((r) => r.annual);
  const sp = spread(values);
  const base = p.base && p.base > 0 ? p.base : null;

  const subs = await fetchApprovedSubmissions();
  const matchingSubs = subs.filter(
    (s: any) => (role === "Any" || s.role_family === role) &&
      (level === "Any" || s.level === level) &&
      (city === "Any" || (s.city || "").toLowerCase() === cityL)
  );
  const verifiedN = matchingSubs.length;
  const verifiedVals = matchingSubs
    .map((s: any) => Number(s.base_eur))
    .filter((v: number) => Number.isFinite(v) && v > 0);
  // Verified salaries only surface at 3+ per slice (same honesty as advertised gates).
  const verifiedMedian = verifiedVals.length >= N_VERIFIED ? Math.round(median(verifiedVals)) : null;

  const cityLabel = city === "Any" ? "Europe" : usable(rows).find(mainPred)?.city || city;

  if (!sp || sp.n < N_MEDIAN) {
    return {
      enough: false, n: sp?.n ?? 0, role, level, city: cityLabel, spread: null,
      advertisedN: sp?.n ?? 0, verifiedN, verifiedMedian, base, basePercentile: null, baseDelta: null,
      topPayers: [], acrossCities: [],
    };
  }
  const topPayers = rankCompaniesBy(rows, roleLevel).slice(0, 6)
    .map((r) => ({ company: r.label, slug: r.slug, midpoint: r.value, n: r.n }));
  const acrossCities = rankCitiesBy(rows, roleLevel).slice(0, 8)
    .map((r) => ({ city: r.label, cityKey: r.label, median: r.value, n: r.n }));

  return {
    enough: true, n: sp.n, role, level, city: cityLabel, spread: sp,
    advertisedN: sp.n, verifiedN, verifiedMedian, base,
    basePercentile: base ? percentileRank(values, base) : null,
    baseDelta: base ? Math.round(base - sp.median) : null,
    topPayers, acrossCities,
  };
}

// ---------------------------------------------------------------------------
// Near-miss unlock kit (admin). Advertised slices sitting at n=5-7 usable — one
// modest data increase publishes them. Also flags slices an approved submission
// has since pushed over the gate (adv < 8 but adv + approved-submissions >= 8).
// READ-ONLY analysis: the public median gate is unchanged (advertised n>=8).
// ---------------------------------------------------------------------------
export interface NearMissRow {
  kind: "role-country" | "role-city" | "company";
  label: string; href: string; role: string | null; place: string | null;
  n: number; needed: number; subs: number; combined: number;
}

export async function getNearMiss(): Promise<{ nearMiss: NearMissRow[]; unlocked: NearMissRow[] }> {
  const rows = usable(await getData());
  const rc = new Map<string, { role: string; place: string; n: number }>();
  const rci = new Map<string, { role: string; place: string; n: number }>();
  const comp = new Map<string, { company: string; n: number }>();
  const bump = <T extends { n: number }>(m: Map<string, T>, k: string, init: T) => {
    const cur = m.get(k) || (m.set(k, init), m.get(k)!); cur.n++;
  };
  for (const r of rows) {
    if (r.roleFamily && r.roleFamily !== "Other") {
      if (r.country) bump(rc, r.roleFamily + " " + r.country, { role: r.roleFamily, place: r.country, n: 0 });
      if (r.city) bump(rci, r.roleFamily + " " + r.city, { role: r.roleFamily, place: r.city, n: 0 });
    }
    if (r.company && !ANON_EMPLOYERS.has(r.company)) bump(comp, r.company, { company: r.company, n: 0 });
  }

  // Approved submissions with a base — the admin's deliberate-seeding lever.
  const subRC = new Map<string, number>(), subRCI = new Map<string, number>(), subComp = new Map<string, number>();
  const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1);
  const sb = getServiceClient();
  if (sb) {
    const { data } = await sb.from("submissions").select("role_family,city,country,company,base_eur,status").eq("status", "approved");
    for (const s of (data as any[]) || []) {
      if (!s.base_eur) continue;
      if (s.role_family && s.country) inc(subRC, s.role_family + " " + s.country);
      if (s.role_family && s.city) inc(subRCI, s.role_family + " " + s.city);
      if (s.company) inc(subComp, s.company);
    }
  }

  const out: NearMissRow[] = [];
  for (const [k, v] of rc) { const sub = subRC.get(k) || 0; out.push({ kind: "role-country", label: v.role + " · " + v.place, href: `/roles/${slugify(v.role)}`, role: v.role, place: v.place, n: v.n, needed: Math.max(0, N_MEDIAN - v.n), subs: sub, combined: v.n + sub }); }
  for (const [k, v] of rci) { const sub = subRCI.get(k) || 0; out.push({ kind: "role-city", label: v.role + " · " + v.place, href: `/locations/${slugify(v.place)}`, role: v.role, place: v.place, n: v.n, needed: Math.max(0, N_MEDIAN - v.n), subs: sub, combined: v.n + sub }); }
  for (const [k, v] of comp) { const sub = subComp.get(k) || 0; out.push({ kind: "company", label: v.company, href: `/companies/${slugify(v.company)}`, role: null, place: v.company, n: v.n, needed: Math.max(0, N_MEDIAN - v.n), subs: sub, combined: v.n + sub }); }

  const nearMiss = out.filter((r) => r.n >= 5 && r.n <= 7).sort((a, b) => b.n - a.n || b.combined - a.combined).slice(0, 50);
  const unlocked = out.filter((r) => r.n < N_MEDIAN && r.combined >= N_MEDIAN).sort((a, b) => b.subs - a.subs);
  return { nearMiss, unlocked };
}

// ---------------------------------------------------------------------------
// Role-scoped live postings + a single-role pay map.
//
// Both are derived from the already-cached getData() rows, so a role page gets
// its map and its "latest postings" list without a new Supabase round-trip and
// under exactly the gates the medians use.
// ---------------------------------------------------------------------------
import { latestFor, sortPostings, toVM, dedupe, type PostingVM } from "./postings";

/** EuropePayData containing ONLY this role — keeps the client payload small. */
const _getRolePayMap = async (role: string): Promise<EuropePayData> => {
  const all = usable(await getData());
  const rp = rolePay(all.filter((r) => r.roleFamily === role));
  // "All roles" is the widget's fallback key; pointing it at the same slice
  // means a stale/unknown initialRole still renders this role, never all of EMEA.
  return { roles: [role], data: { [role]: rp, "All roles": rp } };
};

/** Most recent live postings in a role family. */
const _getRoleLatest = async (role: string, limit = 12): Promise<PostingVM[]> => {
  const rows = await getData();
  return latestFor(rows, (p) => p.roleFamily === role, limit);
};

/** Up to `per` most recent postings per country, for the map's country view. */
const _getRolePostingsByCountry = async (role: string, per = 5): Promise<Record<string, PostingVM[]>> => {
  const rows = await getData();
  const out: Record<string, PostingVM[]> = {};
  for (const p of rows) {
    if (!p.active || p.roleFamily !== role || !p.country) continue;
    (out[p.country] ||= []).push(toVM(p));
  }
  for (const k of Object.keys(out)) out[k] = dedupe(sortPostings(out[k], "new")).slice(0, per);
  return out;
};

/** Every live posting in a role family, for the filterable full list. */
export const getRolePostingsAll = async (role: string): Promise<PostingVM[]> => {
  const rows = await getData();
  return dedupe(sortPostings(rows.filter((p) => p.active && p.roleFamily === role).map(toVM), "new"));
};

// ---------------------------------------------------------------------------
// "Also operates in" — non-EMEA markets an employer names in its own ads.
//
// We only STORE EMEA postings (pipeline drops the rest at ingest), so a company
// page could imply Docker or GitLab exists only in the UK. The one piece of
// in-corpus evidence we do have is the multi-market posting: an ad whose
// location lists an EMEA office alongside a non-EMEA one ("London; Sunnyvale").
// Those strings are read back here and matched against an explicit list of
// non-EMEA places. It is presented as "also operates in" — never as a market we
// benchmark, because we have no pay data for it.
// ---------------------------------------------------------------------------
const NONEMEA_PLACES: [RegExp, string][] = [
  [/\b(united states|u\.?s\.?a|usa|\bus\b|california|colorado|massachusetts|illinois|texas|washington state|new york|san francisco|mountain view|sunnyvale|palo alto|seattle|boston|denver|austin|chicago|atlanta|miami|los angeles|san diego|bellevue|redmond|remote[, -]+us)\b/i, "United States"],
  [/\b(canada|ontario|toronto|vancouver|montr[eé]al|quebec|\bcan\b)\b/i, "Canada"],
  [/\b(australia|sydney|melbourne|brisbane|perth|new south wales|victoria, australia)\b/i, "Australia"],
  [/\b(new zealand|auckland|wellington, nz)\b/i, "New Zealand"],
  [/\b(india|bengaluru|bangalore|delhi|gurgaon|gurugram|noida|mumbai|hyderabad|pune|chennai)\b/i, "India"],
  [/\b(singapore)\b/i, "Singapore"],
  [/\b(japan|tokyo|osaka)\b/i, "Japan"],
  [/\b(china|shanghai|beijing|shenzhen)\b/i, "China"],
  [/\b(hong kong)\b/i, "Hong Kong"],
  [/\b(south korea|seoul)\b/i, "South Korea"],
  [/\b(brazil|brasil|s[aã]o paulo|rio de janeiro)\b/i, "Brazil"],
  [/\b(mexico|m[eé]xico|mexico city|guadalajara)\b/i, "Mexico"],
  [/\b(argentina|buenos aires)\b/i, "Argentina"],
  [/\b(chile|santiago, chile)\b/i, "Chile"],
  [/\b(colombia|bogot[aá]|medell[ií]n)\b/i, "Colombia"],
  [/\b(philippines|manila)\b/i, "Philippines"],
  [/\b(vietnam|viet nam|hanoi|ho chi minh)\b/i, "Vietnam"],
  [/\b(indonesia|jakarta)\b/i, "Indonesia"],
  [/\b(malaysia|kuala lumpur)\b/i, "Malaysia"],
  [/\b(thailand|bangkok)\b/i, "Thailand"],
  [/\b(taiwan|taipei)\b/i, "Taiwan"],
  [/\b(latam|latin america)\b/i, "Latin America"],
];

const _multiMarketLocations = unstable_cache(
  async (): Promise<{ company: string; location: string }[]> => {
    const sb = getSupabase();
    if (!sb) return [];
    const { data } = await sb
      .from("job_postings")
      .select("company,location")
      .eq("status", "active").eq("multi_market", true)
      .limit(2000);
    return ((data as any[]) || []).map((r) => ({ company: r.company, location: r.location || "" }));
  },
  ["trueline-multimarket-v1"],
  { revalidate: 3600 }
);

export async function getAlsoOperates(company: string): Promise<string[]> {
  const rows = await _multiMarketLocations();
  const out = new Set<string>();
  for (const r of rows) {
    if (r.company !== company || !r.location) continue;
    for (const [re, name] of NONEMEA_PLACES) if (re.test(r.location)) out.add(name);
  }
  return [...out].sort();
}

// ---------------------------------------------------------------------------
// "Recently added by the community" — APPROVED submissions only.
//
// Pay is shown as a 5k BAND, never the exact figure someone sent us: an exact
// number plus a role, level and city is identifying, and we promised every
// contributor their figure would only ever appear inside an aggregate.
//
// The module is hidden entirely below MIN_COMMUNITY approved entries in scope,
// so it can never read as "the community" on the strength of one person.
// ---------------------------------------------------------------------------
export const MIN_COMMUNITY = 3;

// A count of user submissions ("0 verified employee submissions") reads as an
// empty room until there are enough of them to mean something. Below this,
// no submission COUNT is shown anywhere — not as zero, not as a placeholder.
export const SUBMISSION_COUNT_MIN = 25;
const BAND = 5000;

export interface CommunityEntry {
  role: string;
  level: string | null;
  city: string | null;
  country: string | null;
  company: string | null;
  bandLo: number;
  bandHi: number;
  addedMs: number;
}

const _approvedSubmissions = unstable_cache(
  async (): Promise<any[]> => {
    const sb = getSupabase();
    if (!sb) return [];
    const { data } = await sb
      .from("submissions")
      .select("role_family,level,company,city,country,base_eur,created_at")
      .eq("status", "approved")
      .order("created_at", { ascending: false })
      .limit(200);
    return (data as any[]) || [];
  },
  ["trueline-community-v1"],
  { revalidate: 900 }
);

/**
 * Recent approved submissions, newest first. Pass a company to scope it.
 * Returns [] — so the caller renders nothing at all — until the gate is met.
 */
export async function getCommunityActivity(company?: string, limit = 6): Promise<CommunityEntry[]> {
  const rows = (await _approvedSubmissions()).filter(
    (r) => r.base_eur > 0 && r.role_family && (!company || r.company === company)
  );
  if (rows.length < MIN_COMMUNITY) return [];
  return rows.slice(0, limit).map((r) => {
    const lo = Math.floor(r.base_eur / BAND) * BAND;
    return {
      role: r.role_family,
      level: r.level || null,
      city: r.city || null,
      country: r.country || null,
      company: r.company || null,
      bandLo: lo,
      bandHi: lo + BAND,
      addedMs: parseDate(r.created_at),
    };
  });
}

// ---------------------------------------------------------------------------
// Places whose PAGES actually resolve.
//
// getCityList/getCountryList return every place with at least one salaried ad,
// but /locations/[city] and /locations/country/[country] only resolve a slug
// once the place has PRESENCE (8) ACTIVE ads. Listing the former in the sitemap
// pointed crawlers at 324 URLs that 404 — including uncanonicalised location
// strings like "ireland-united-kingdom" and "london-remote". This returns
// exactly what the pages will serve.
// ---------------------------------------------------------------------------
const _getRoutablePlaces = async (): Promise<{ cities: string[]; countries: string[] }> => {
  const [cities, countries] = await Promise.all([activeNames("city"), activeNames("country")]);
  return { cities: cities.sort(), countries: countries.sort() };
};

// ---------------------------------------------------------------------------
// Salary-transparency statistics (/insights/salary-transparency-statistics).
// Disclosure = the ad stated any salary we could read (same `disclosed` flag
// the rest of the site uses); medians use the usual n >= 8 gate.
// ---------------------------------------------------------------------------
const EU27 = new Set([
  "Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Czech Republic", "Denmark", "Estonia", "Finland",
  "France", "Germany", "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta",
  "Netherlands", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden",
]);
export interface DisclosureRow { name: string; tracked: number; disclosed: number; pct: number }
export interface TransparencyStats {
  tracked: number; disclosed: number; pct: number; // complete employer feeds only
  allTracked: number; filteredTracked: number;     // every live ad / ads from salary-filtered feeds
  salaried: number; emeaMedian: number | null;
  eu: DisclosureRow; nonEu: DisclosureRow; nonEuCountries: string[];
  byCountry: (DisclosureRow & { median: number | null; n: number })[]; // >= 100 full-feed ads
  byAts: (DisclosureRow & { filtered: boolean })[]; // platforms with >= 100 ads
}
function disc(name: string, rows: Posting[]): DisclosureRow {
  const d = rows.filter((p) => p.disclosed).length;
  return { name, tracked: rows.length, disclosed: d, pct: rows.length ? Math.round((d / rows.length) * 100) : 0 };
}
/** Disclosure over complete employer feeds only, for any slice. */
export async function getBoardDisclosure(pred: (p: Posting) => boolean): Promise<DisclosureRow> {
  const rows = (await getData()).filter(pred);
  const r = disclosureRate(rows);
  return { name: "", tracked: r.base, disclosed: rows.filter((p) => p.fullFeed && p.disclosed).length, pct: r.pct ?? 0 };
}
const _getTransparencyStats = async (): Promise<TransparencyStats> => {
  const rows = await getData();
  const full = rows.filter((p) => p.fullFeed);
  const u = usable(rows);
  const withCountry = full.filter((p) => p.country);
  const euRows = withCountry.filter((p) => EU27.has(p.country!));
  const nonEuRows = withCountry.filter((p) => !EU27.has(p.country!));
  const nonEuCount = new Map<string, number>();
  for (const p of nonEuRows) nonEuCount.set(p.country!, (nonEuCount.get(p.country!) || 0) + 1);

  // Medians use every usable salary (real pay, whatever the feed); the rate
  // and the >=100-ad threshold use complete feeds only.
  const salByCountry = new Map<string, number[]>();
  for (const p of u) { if (!p.country) continue; const a = salByCountry.get(p.country) || []; a.push(p.annual); salByCountry.set(p.country, a); }
  const byC = new Map<string, Posting[]>();
  for (const p of withCountry) { const a = byC.get(p.country!) || []; a.push(p); byC.set(p.country!, a); }
  const byCountry = [...byC.entries()].filter(([, v]) => v.length >= 100).map(([c, v]) => {
    const vals = salByCountry.get(c) || [];
    return { ...disc(c, v), n: vals.length, median: vals.length >= N_MEDIAN ? Math.round(median(vals)) : null };
  }).sort((a, b) => b.pct - a.pct || b.tracked - a.tracked);

  const byA = new Map<string, Posting[]>();
  for (const p of rows) { if (!p.ats) continue; const a = byA.get(p.ats) || []; a.push(p); byA.set(p.ats, a); }
  const byAts = [...byA.entries()].filter(([, v]) => v.length >= 100)
    .map(([a, v]) => ({ ...disc(a, v), filtered: SALARY_FILTERED_FEEDS.has(a) }))
    .sort((x, y) => Number(x.filtered) - Number(y.filtered) || y.pct - x.pct);

  const all = disc("All", full);
  return {
    tracked: all.tracked, disclosed: all.disclosed, pct: all.pct,
    allTracked: rows.length, filteredTracked: rows.length - full.length,
    salaried: u.length,
    emeaMedian: u.length >= N_MEDIAN ? Math.round(median(u.map((p) => p.annual))) : null,
    eu: disc("EU member states", euRows), nonEu: disc("Outside the EU", nonEuRows),
    nonEuCountries: [...nonEuCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c),
    byCountry, byAts,
  };
};

// ---------------------------------------------------------------------------
// Derived results, memoised in process memory alongside the corpus (see
// getData). Every helper above walks the whole 12-month corpus (~64k rows);
// their RESULTS are small, so a warm instance answers repeat pages without
// walking it again. Keyed by helper name + arguments; dropped whenever the
// corpus itself is reloaded, so a result is never older than its rows.
// (Next's unstable_cache was tried first: nested inside the shard caches it
// stalled static generation past the 60 s worker limit.)
// ---------------------------------------------------------------------------
const derived = new Map<string, { rows: unknown; value: Promise<unknown> }>();
function memo<F extends (...a: any[]) => Promise<any>>(fn: F, name: string): F {
  return (async (...args: any[]) => {
    const rows = await getData(); // also refreshes `mem` when it has expired
    const key = name + JSON.stringify(args);
    const hit = derived.get(key);
    if (hit && hit.rows === mem?.rows) return hit.value;
    const value = fn(...args);
    derived.set(key, { rows: mem?.rows, value });
    value.catch(() => derived.delete(key));
    void rows;
    return value;
  }) as unknown as F;
}
export const getLiveStats = memo(_getLiveStats, "getLiveStats");
export const getRoleFamilies = memo(_getRoleFamilies, "getRoleFamilies");
export const getCityList = memo(_getCityList, "getCityList");
export const getCountryList = memo(_getCountryList, "getCountryList");
export const getRoleIndex = memo(_getRoleIndex, "getRoleIndex");
export const getRoleActivity = memo(_getRoleActivity, "getRoleActivity");
export const getCountryIndex = memo(_getCountryIndex, "getCountryIndex");
export const getCityIndex = memo(_getCityIndex, "getCityIndex");
export const getEuropePayData = memo(_getEuropePayData, "getEuropePayData");
export const getSectorCounts = memo(_getSectorCounts, "getSectorCounts");
export const roleFromSlug = memo(_roleFromSlug, "roleFromSlug");
export const cityFromSlug = memo(_cityFromSlug, "cityFromSlug");
export const countryFromSlug = memo(_countryFromSlug, "countryFromSlug");
export const getLeaderboards = memo(_getLeaderboards, "getLeaderboards");
export const countriesForRole = memo(_countriesForRole, "countriesForRole");
export const getCountryLeaderboard = memo(_getCountryLeaderboard, "getCountryLeaderboard");
export const getRoleHub = memo(_getRoleHub, "getRoleHub");
export const getRoleLevelHub = memo(_getRoleLevelHub, "getRoleLevelHub");
export const getRoleLevelIndex = memo(_getRoleLevelIndex, "getRoleLevelIndex");
export const getRolePlaceHub = memo(_getRolePlaceHub, "getRolePlaceHub");
export const getRolePlaceIndex = memo(_getRolePlaceIndex, "getRolePlaceIndex");
export const resolveRolePlace = memo(_resolveRolePlace, "resolveRolePlace");
const locationHub = memo(_locationHub, "locationHub");
export const getCountryDetail = memo(_getCountryDetail, "getCountryDetail");
export const getCityDetail = memo(_getCityDetail, "getCityDetail");
export const getCompanyBySlug = memo(_getCompanyBySlug, "getCompanyBySlug");
export const getAllCompanySlugs = memo(_getAllCompanySlugs, "getAllCompanySlugs");
export const getCompare = memo(_getCompare, "getCompare");
export const getCompareRole = memo(_getCompareRole, "getCompareRole");
export const getCityMapData = memo(_getCityMapData, "getCityMapData");
export const getHomeComposition = memo(_getHomeComposition, "getHomeComposition");
export const getHeroBand = memo(_getHeroBand, "getHeroBand");
export const getWeeklyTrends = memo(_getWeeklyTrends, "getWeeklyTrends");
export const getSectors = memo(_getSectors, "getSectors");
export const getFilterOptions = memo(_getFilterOptions, "getFilterOptions");
export const searchSalaries = memo(_searchSalaries, "searchSalaries");
export const getRolePayMap = memo(_getRolePayMap, "getRolePayMap");
export const getRoleLatest = memo(_getRoleLatest, "getRoleLatest");
export const getRolePostingsByCountry = memo(_getRolePostingsByCountry, "getRolePostingsByCountry");
export const getRoutablePlaces = memo(_getRoutablePlaces, "getRoutablePlaces");
export const getTransparencyStats = memo(_getTransparencyStats, "getTransparencyStats");
