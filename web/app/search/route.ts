import { NextResponse, type NextRequest } from "next/server";
import { unstable_cache } from "next/cache";
import {
  getData, sliceOf, getFilterOptions, getCompaniesBoard, getRoleIndex, getRoutablePlaces, type Posting,
} from "@/lib/data";
import { parseQuery } from "@/lib/parseQuery";
import { levelSlug, levelHeading } from "@/lib/levels";
import { familyLabel } from "@/lib/roleNames";
import { slugify } from "@/lib/format";
import { WATCHLIST } from "@/lib/watchlist";

// The one search resolver. Parses role + level + place (or company) and sends
// the user to the most specific page that actually PUBLISHES (n >= 8):
//   role + level        -> /roles/r/level, else /roles/r + "Showing all levels — Senior has n=X"
//   role + place        -> /roles/r/{city|country}/p, else /roles/r + a note
//   place only          -> city / country page;  company -> company page;  nothing -> /request
// The destination prints what matched and what was ignored (?m=, ?x=, ?note=),
// so no part of a query is ever dropped silently.
export const dynamic = "force-dynamic";

// Names only — small enough for the data cache (the 2 MB item limit silently
// refused the previous, index-carrying lookup, so every search rebuilt it).
// Places are the ROUTABLE ones: a search can only ever land on a real page.
const searchLookup = unstable_cache(async () => {
  const [opts, board, roleIdx, places] = await Promise.all([getFilterOptions(), getCompaniesBoard(), getRoleIndex(), getRoutablePlaces()]);
  return {
    roles: opts.roles,
    cities: places.cities, countries: places.countries,
    companies: [
      ...board.map((c) => ({ name: c.company, slug: c.slug })),
      ...WATCHLIST.filter((w) => !board.some((c) => c.slug === slugify(w.name))).map((w) => ({ name: w.name, slug: slugify(w.name) })),
    ],
    publishing: roleIdx.filter((r) => r.median != null).map((r) => r.name),
  };
}, ["search-lookup-v3"], { revalidate: 3600 });

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const raw = (url.searchParams.get("q") || "").slice(0, 160);
  const loc = (url.searchParams.get("loc") || "").slice(0, 80);
  const full = [raw, loc].filter(Boolean).join(" ").trim();
  const go = (path: string, extra: Record<string, string> = {}) => {
    const dest = new URL(path, url.origin);
    for (const [k, v] of Object.entries(extra)) if (v) dest.searchParams.set(k, v);
    return NextResponse.redirect(dest, 303);
  };
  if (!full) return go("/");

  const L = await searchLookup();
  const p = parseQuery(full, { roles: L.roles, cities: L.cities.map((label) => ({ label })), companies: L.companies, countries: L.countries });
  const x = (p.ignored || []).join(" ");
  if (p.companySlug) return go(`/companies/${p.companySlug}`, { sq: full, x });

  const place = p.city ?? p.country;
  const placeKind: "city" | "country" | null = p.city ? "city" : p.country ? "country" : null;
  const notes: string[] = [];

  if (p.role) {
    const role = p.role;
    if (!L.publishing.includes(role) && role !== "Other") return go(`/request`, { q: full });
    const label = familyLabel(role), slug = slugify(role);
    const m = [p.level ? levelHeading(p.level, label) : label, place].filter(Boolean).join(" · ");
    // Only the one or two slices this query needs — one pass each over the
    // per-request-cached rows, never a full index.
    const rows = await getData();
    const inPlace = (r: Posting) => (placeKind === "city" ? r.city === place : r.country === place);
    const rp = place && role !== "Other" ? sliceOf(rows, (r) => r.roleFamily === role && inPlace(r)) : null;
    if (rp && !rp.gated) {
      if (p.level) notes.push(`Showing all levels in ${place} — ${levelHeading(p.level, label)} pay isn't broken out per market`);
      return go(`/roles/${slug}/${placeKind}/${slugify(place!)}`, { sq: full, m, x, note: notes.join(". ") });
    }
    if (place) notes.push(`${label} in ${place} has n=${rp?.n ?? 0} salaried ads (needs 8) — showing all of Europe`);
    if (p.level) {
      const rl = sliceOf(rows, (r) => r.roleFamily === role && r.level === p.level && r.levelExplicit);
      if (!rl.gated) return go(`/roles/${slug}/${levelSlug(p.level)}`, { sq: full, m, x, note: notes.join(". ") });
      // Say it in the user's words: "Lead (Staff+) has n=7", not just "Staff+".
      const typed = p.levelText && p.levelText.toLowerCase() !== p.level.toLowerCase()
        ? `${p.levelText.charAt(0).toUpperCase()}${p.levelText.slice(1)} (${p.level})` : p.level;
      notes.push(`Showing all levels — ${typed} has n=${rl.n} salaried ads (needs 8)`);
    }
    return go(`/roles/${slug}`, { sq: full, m, x, note: notes.join(". ") });
  }

  const levelNote = p.level ? `No role recognised — showing every role and level in ${place}` : "";
  if (p.city) return go(`/locations/${slugify(p.city)}`, { sq: full, m: p.city, x, note: levelNote });
  if (p.country) return go(`/locations/country/${slugify(p.country)}`, { sq: full, m: p.country, x, note: levelNote });
  return go(`/request`, { q: full });
}
