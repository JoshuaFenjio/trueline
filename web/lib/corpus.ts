// The statistics corpus: how a raw job_postings row becomes a Posting, and how
// reposts collapse to one ad. Pure, with no Next or server-only imports, so the
// data layer (lib/data.ts) and offline reports (scripts/) share one definition.
import { annualMidpointEur } from "./stats";
import { levelBucket, levelHasSignal, isTrainee, Level } from "./levels";
import { sectorOf, Sector } from "./sectors";
import { resolvePlace, isMultiCountry } from "./geo";

export interface Posting {
  company: string;
  ats: string | null; // source platform (greenhouse, ashby, personio, …)
  fullFeed: boolean; // complete employer feed (counts toward disclosure rates)
  sector: Sector;
  roleFamily: string;
  title: string; // raw advertised title (for distinct-title counts)
  level: Level; // stored (pipeline.classify_level) or read-time levelBucket fallback
  levelExplicit: boolean; // title carried a real seniority signal (level_source='explicit')
  city: string | null;
  country: string | null;
  remote: boolean;
  annual: number | null; // usable base for stats, or null
  currency: string | null; // native currency (for EUR-only vs normalized views)
  disclosed: boolean; // ad stated any salary (source !== none)
  multiMarket: boolean; // spans an EMEA and a non-EMEA office
  url: string | null;
  dateMs: number; // posted_at parsed (temporal signal for trends)
  firstSeenMs: number; // when our scraper first saw the ad (the 12-month window key)
  // Still open on the employer's board. Statistics use every ad in the window;
  // "latest postings" lists show only these.
  active: boolean;
  // Advertised EUR band for DISPLAY only (never used in a median). Present only
  // when the row is trusted enough to count in stats (annual !== null) AND the
  // pair annualizes sanely — see annualizeRange. Null => show the midpoint.
  band: { lo: number; hi: number } | null;
}

// The statistics window: ads first seen in the trailing 12 months, open or
// since closed. Said on the site as "from ads posted in the last 12 months".
export const WINDOW_DAYS = 365;
export const WINDOW_LABEL = "from ads posted in the last 12 months";

export const SELECT_COLS =
  "company,ats,role_family,title,city,location,country,remote,salary_eur_min,salary_eur_max,salary_period,salary_source,currency,level,level_source,url,posted_at,region,multi_market,status,first_seen";

function parseDate(s: string | null): number {
  if (!s) return 0;
  const t = Date.parse(s);
  return Number.isNaN(t) ? 0 : t;
}

// Currencies we trust as genuine EMEA base pay. A salary quoted in any other
// currency on an (already EMEA-only) posting is US/global-band leakage — e.g.
// Wolt publishing USD bands on Athens roles, ElevenLabs global USD across the
// EU — not the local market, so we don't count it in medians or Pay Scores.
export const EMEA_CURRENCIES = new Set([
  "EUR", "GBP", "CHF", "SEK", "DKK", "NOK", "PLN", "CZK", "HUF", "RON", "BGN",
  "HRK", "ISK", "ILS", "AED", "SAR", "QAR", "KWD", "BHD", "OMR", "EGP", "ZAR",
  "NGN", "KES", "MAD", "TND", "TRY", "UAH", "GEL", "RSD",
]);

// Feeds that only ever hand us ads WITH a salary (filtered at ingest in
// new_sources.py, or salary-mandatory boards). Their salaries are real and
// count in medians, but they must never count toward a disclosure RATE —
// a feed that is 100% salaried by construction says nothing about how often
// employers publish pay. Rates use complete employer feeds (ATS boards,
// Personio) only: there we read every ad a company publishes.
export const SALARY_FILTERED_FEEDS = new Set(["germantechjobs", "himalayas", "landing_jobs", "itjobs", "adzuna", "reed"]);

// Annualize an advertised RANGE as a pair (not per-bound), so a monthly range
// straddling the 25k threshold can't invert into "€204k–€55k". Swaps inverted
// pairs, applies one period decision to both bounds, and rejects ratio > 3.
export function annualizeRange(min: number | null, max: number | null, period: string | null): { lo: number; hi: number } | null {
  let lo = min && min > 0 ? min : null;
  let hi = max && max > 0 ? max : null;
  if (lo == null && hi == null) return null;
  if (lo == null) lo = hi;
  if (hi == null) hi = lo;
  if (lo! > hi!) [lo, hi] = [hi, lo]; // swap inverted
  if (lo! < 1000 && hi! >= 10_000) return null; // digit-grouping misparse
  const p = (period || "year").toLowerCase();
  // Period-aware width gate: annual bands up to 4x, monthly/hourly strict 3x.
  if (hi! / lo! > (p === "year" ? 4 : 3)) return null;
  let f = 1;
  if (p === "month") f = hi! > 25_000 ? 1 : 12; // decide once from the top bound
  else if (p === "hour") f = hi! <= 400 ? 1720 : 1;
  return { lo: Math.round(lo! * f), hi: Math.round(hi! * f) };
}

export function mapRow(r: any): Posting | null {
  // region / multi_market are tagged by the pipeline (see classify_region)
  // and stored in Supabase — read them directly, no recompute.
  const multiMarket = r.multi_market === true;
  // Non-EMEA rows (e.g. "Lake Zurich, Illinois") are excluded entirely.
  if (r.region === "NONEMEA") return null;

  // 'parsed_suspect' rows disclosed a number our parser couldn't trust
  // (OTE-as-base, inverted, or digit-grouping misparse) — treat as if no
  // salary was stated: excluded from medians AND from transparency %.
  const disclosed = r.salary_source && r.salary_source !== "none" && r.salary_source !== "parsed_suspect";
  let annual = disclosed ? annualMidpointEur(r) : null;
  // Reject non-EMEA-currency salaries as EMEA base pay.
  if (annual !== null && !EMEA_CURRENCIES.has((r.currency || "EUR").toUpperCase())) annual = null;
  // Intern / working-student / apprentice pay is a stipend — keep the row
  // (still counts as disclosed) but exclude it from salary medians.
  if (annual !== null && isTrainee(r.title)) annual = null;

  // A location naming 2+ countries (or tagged multi_market by the pipeline)
  // is a multi-market ad: no city, no single country — it stays in role,
  // company and EMEA-wide figures but out of every city/country ranking.
  const multi = multiMarket || isMultiCountry(r.location, r.city);
  const place = multi ? { city: null, country: null, remote: true } : resolvePlace(r.city || r.location, r.country, r.currency);
  // Display band: same trust gate as `annual` (so a band never appears on a row
  // we wouldn't count), annualized as a pair so a monthly range can't invert.
  const band = annual !== null ? annualizeRange(r.salary_eur_min, r.salary_eur_max, r.salary_period) : null;
  return {
    company: r.company, ats: r.ats || null, fullFeed: !SALARY_FILTERED_FEEDS.has(r.ats || ""), sector: sectorOf(r.company), roleFamily: r.role_family || "Other",
    title: r.title || "", level: (r.level as Level) || levelBucket(r.title),
    levelExplicit: r.level_source ? r.level_source === "explicit" : levelHasSignal(r.title),
    city: place.city, country: place.country,
    remote: place.remote || !!r.remote, annual, currency: r.currency || null, disclosed: !!disclosed, multiMarket: multi,
    url: r.url || null, dateMs: parseDate(r.posted_at), firstSeenMs: parseDate(r.first_seen),
    active: r.status === "active", band,
  };
}

// ---------------------------------------------------------------------------
// Repost dedupe. Once closed ads count, an employer that re-lists the same job
// (new URL, same everything else) would count twice, and the same ad mirrored
// on two boards already did. One ad = same company + normalised title +
// location + advertised band. The kept copy is the open one if any, else the
// most recently seen.
// ---------------------------------------------------------------------------
export function normTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    // gender / contract markers that vary between reposts of one job
    .replace(/\((?:[mwfdxhai]\s*[/|,]\s*)+[mwfdxhai]\)|\b[mwfdx]\/[mwfdx](?:\/[mwfdx])?\b/g, " ")
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim().replace(/\s+/g, " ");
}

export function repostKey(p: Posting): string {
  const loc = p.city ?? p.country ?? (p.multiMarket ? "multi" : "remote");
  // Band rounded to €1k so FX drift between scrapes doesn't split one ad in two.
  const band = p.band
    ? `${Math.round(p.band.lo / 1000)}-${Math.round(p.band.hi / 1000)}`
    : p.annual !== null ? `m${Math.round(p.annual / 1000)}` : p.disclosed ? "d" : "none";
  return `${p.company.toLowerCase()}|${normTitle(p.title)}|${loc.toLowerCase()}|${band}`;
}

export function dedupeReposts(rows: Posting[]): Posting[] {
  const keep = new Map<string, Posting>();
  for (const p of rows) {
    const k = repostKey(p);
    const cur = keep.get(k);
    if (!cur || (p.active && !cur.active) || (p.active === cur.active && p.firstSeenMs > cur.firstSeenMs)) keep.set(k, p);
  }
  return [...keep.values()];
}
