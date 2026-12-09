import { NextResponse, type NextRequest } from "next/server";
import { unstable_cache } from "next/cache";
import {
  getFilterOptions, getCompaniesBoard, getRoleLevelIndex, getRolePlaceIndex, getRoleIndex,
  getCountryIndex, getRoutablePlaces,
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
//   role (+ level) only -> as above;  place only -> city / country page
//   company             -> company page;  nothing  -> /request
// The destination prints what matched and what was ignored (?m=, ?x=, ?note=),
// so no part of a query is ever dropped silently.
export const dynamic = "force-dynamic";

// Everything the resolver needs, precomputed and cached for an hour (the same
// cadence as the data). Small: names, slugs and gate flags only — so a search
// never touches the 33k-row dataset on the request path.
const searchLookup = unstable_cache(async () => {
  const [opts, board, countryIdx, roleLevels, rolePlaces, roleIdx, places] = await Promise.all([
    getFilterOptions(), getCompaniesBoard(), getCountryIndex(), getRoleLevelIndex(), getRolePlaceIndex(),
    getRoleIndex(), getRoutablePlaces(),
  ]);
  return {
    opts: { roles: opts.roles, cities: opts.cities.map((c) => ({ label: c.label })) },
    companies: [
      ...board.map((c) => ({ name: c.company, slug: c.slug })),
      ...WATCHLIST.filter((w) => !board.some((c) => c.slug === slugify(w.name))).map((w) => ({ name: w.name, slug: slugify(w.name) })),
    ],
    countries: countryIdx.map((c) => c.name),
    roleLevels: roleLevels.map(({ role, level, levelSlug, n, hasMedian }) => ({ role, level, levelSlug, n, hasMedian })),
    rolePlaces: rolePlaces.map(({ role, kind, place, placeSlug, n, hasMedian }) => ({ role, kind, place, placeSlug, n, hasMedian })),
    roles: roleIdx.map((r) => ({ name: r.name })),
    places,
  };
}, ["search-lookup-v1"], { revalidate: 3600 });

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

  const { opts, companies, countries, roleLevels, rolePlaces, roles, places } = await searchLookup();
  const p = parseQuery(full, { roles: opts.roles, cities: opts.cities, companies, countries });
  const x = (p.ignored || []).join(" ");
  if (p.companySlug) return go(`/companies/${p.companySlug}`, { sq: full, x });

  const place = p.city ?? p.country;
  const placeKind = p.city ? "city" : p.country ? "country" : null;
  const notes: string[] = [];

  if (p.role) {
    const label = familyLabel(p.role);
    const slug = slugify(p.role);
    const m = [p.level && levelHeading(p.level, label), !p.level && label, place].filter(Boolean).join(" · ");
    const rl = p.level ? roleLevels.find((r) => r.role === p.role && r.level === p.level) : null;
    const rp = place && placeKind ? rolePlaces.find((r) => r.role === p.role && r.kind === placeKind && r.place === place) : null;

    // Role + place: the market page carries all levels; say so if a level was asked.
    if (rp?.hasMedian) {
      if (p.level) notes.push(`Showing all levels in ${place} — ${levelHeading(p.level, label)} pay isn't broken out per market`);
      return go(`/roles/${slug}/${placeKind}/${rp.placeSlug}`, { sq: full, m, x, note: notes.join(". ") });
    }
    if (place) notes.push(`${label} in ${place} has n=${rp?.n ?? 0} salaried ads (needs 8) — showing all of EMEA`);
    if (rl?.hasMedian && !place) return go(`/roles/${slug}/${rl.levelSlug}`, { sq: full, m, x });
    if (rl?.hasMedian) return go(`/roles/${slug}/${rl.levelSlug}`, { sq: full, m, x, note: notes.join(". ") });
    if (p.level) notes.push(`Showing all levels — ${p.level} has n=${rl?.n ?? 0} salaried ads (needs 8)`);
    if (!roles.some((r) => r.name === p.role)) return go(`/request`, { q: full });
    return go(`/roles/${slug}`, { sq: full, m, x, note: notes.join(". ") });
  }

  // Place only. A level with no role can't narrow a place page — say so.
  const levelNote = p.level ? `No role recognised — showing every role and level in ${place}` : "";
  if (p.city && places.cities.includes(p.city)) {
    return go(`/locations/${slugify(p.city)}`, { sq: full, m: p.city, x, note: levelNote });
  }
  if (p.country && places.countries.includes(p.country)) {
    return go(`/locations/country/${slugify(p.country)}`, { sq: full, m: p.country, x, note: levelNote });
  }
  // Nothing we can resolve: the role-request flow, which shows the query back.
  return go(`/request`, { q: full });
}
