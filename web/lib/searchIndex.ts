import "server-only";
import { getFilterOptions, getCompaniesBoard, getCountryList } from "./data";
import { WATCHLIST } from "./watchlist";
import { slugify } from "./format";

export interface SearchIndex {
  roles: string[];
  cities: { label: string; n: number }[];
  companies: { name: string; slug: string }[];
  countries: string[];
}

// Everything the type-ahead search suggests from. Served as one cached JSON
// file (/api/search-index) that the search box fetches on first focus, rather
// than inlined into every page: inline, it was ~180 KB of every page's HTML.
export async function getSearchIndex(): Promise<SearchIndex> {
  const [opts, board, countries] = await Promise.all([getFilterOptions(), getCompaniesBoard(), getCountryList()]);
  const slugs = new Set(board.map((c) => c.slug));
  return {
    roles: opts.roles,
    cities: opts.cities.map((c) => ({ label: c.label, n: c.n })),
    companies: [
      ...board.map((c) => ({ name: c.company, slug: c.slug })),
      ...WATCHLIST.filter((w) => !slugs.has(slugify(w.name))).map((w) => ({ name: w.name, slug: slugify(w.name) })),
    ],
    countries: countries.map((c) => c.country).sort(),
  };
}
