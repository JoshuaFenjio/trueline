import data from "./devSurvey.json";

// Stack Overflow Developer Survey figures (built by scripts/dev_survey.py).
// SELF-REPORTED total compensation of full-time respondents — a different
// measure from advertised base pay. Shown only in its own labelled card; it
// never feeds a median, gate, ranking, Pay Score or structured data.
type YearFig = { median: number; p25: number; p75: number; n: number; countries: { country: string; median: number; n: number }[] };
const ROLES = data.roles as Record<string, Record<string, YearFig>>;
export const DEV_SURVEY_META = data.meta;

export interface DevSurveyFigure {
  role: string; year: number; place: string; // "Europe" or a country
  median: number; n: number; p25: number | null; p75: number | null;
  countries: { country: string; median: number; n: number }[]; // Europe view only
  earlier: { year: number; median: number; n: number }[]; // older years, same place, n >= gate
}

/** Latest survey year where this role (in this country, if given) has n >= 8. */
export function devSurveyFor(role: string, country?: string): DevSurveyFigure | null {
  const years = ROLES[role];
  if (!years) return null;
  const pick = (y: YearFig) => (country ? y.countries.find((c) => c.country === country) ?? null : y);
  const ordered = Object.keys(years).map(Number).sort((a, b) => b - a);
  const hits = ordered.map((y) => ({ y, f: pick(years[String(y)]) })).filter((h) => h.f && h.f.n >= data.meta.gate);
  if (!hits.length) return null;
  const { y, f } = hits[0];
  const full = country ? null : (f as YearFig);
  return {
    role, year: y, place: country ?? "Europe", median: f!.median, n: f!.n,
    p25: full?.p25 ?? null, p75: full?.p75 ?? null,
    countries: full ? full.countries : [],
    earlier: hits.slice(1).map((h) => ({ year: h.y, median: h.f!.median, n: h.f!.n })),
  };
}
