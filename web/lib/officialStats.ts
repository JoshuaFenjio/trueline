// Official pay statistics — CONTEXT ONLY.
//
// Imported by official_stats/fetch_official.py into officialStats.json (ONS
// ASHE Table 14.7a; Eurostat SES 2022 earn_ses22_49). These figures describe
// ACTUAL pay of ALL employees in a statistical occupation group; SalaryRadar
// figures describe ADVERTISED base pay in live job ads. They measure different
// things, so they are never blended into any median, sample gate, ranking,
// Pay Score or schema: this module is imported only by the OfficialStatsCard
// and the methodology page. Keep it that way.
//
// MAPPING — conservative by design. A family is mapped only where the official
// occupation title names the same job; anything ambiguous stays unmapped and
// simply shows no card. Documented in official_stats/MAPPING.md.
import raw from "./officialStats.json";

export interface SocMap { code: string; note?: string }
/** Role family -> ONS SOC 2020 4-digit unit group (UK, ASHE). */
export const SOC_MAP: Record<string, SocMap> = {
  "Software Engineer": { code: "2134" },
  "Backend": { code: "2134" },
  "Frontend": { code: "2134" },
  "Mobile": { code: "2134" },
  "QA/Test": { code: "2136" },
  "Security Engineer": { code: "2135" },
  "SecOps": { code: "2135" },
  "Data Analyst": { code: "3544" },
  "Account Executive": { code: "3556" },
  "Account Manager": { code: "3556" },
  "Consultant": { code: "2431" },
};

/** Role family -> ISCO-08 MAJOR group (Eurostat SES publishes 1-digit only).
 *  Only families whose ISCO-08 unit groups unambiguously sit in one major
 *  group. Data Analyst (2511 vs 3314) and the sales families (1221 / 2433 /
 *  3322) straddle major groups, so they stay unmapped. */
export const ISCO_MAP: Record<string, "OC2"> = {
  "Software Engineer": "OC2", "Backend": "OC2", "Frontend": "OC2", "Mobile": "OC2",
  "QA/Test": "OC2", "Security Engineer": "OC2", "SecOps": "OC2", "Consultant": "OC2",
};

type Raw = typeof raw;
export const OFFICIAL = raw as Raw;

export interface OfficialFigure {
  kind: "ashe" | "ses";
  value: number; currency: "GBP" | "EUR"; stat: "median" | "mean";
  group: string; groupCode: string; geo: string; year: number;
  provisional: boolean; scope: string; sourceLabel: string; url: string;
}

function ashe(role: string): OfficialFigure | null {
  const m = SOC_MAP[role];
  const occ = m && (OFFICIAL.ashe.occupations as Record<string, { name: string; median: number | null }>)[m.code];
  if (!occ || occ.median == null) return null; // suppressed by ONS -> no card
  return {
    kind: "ashe", value: occ.median, currency: "GBP", stat: "median",
    group: occ.name, groupCode: `SOC 2020 ${m.code}`, geo: "United Kingdom", year: OFFICIAL.ashe.year,
    provisional: OFFICIAL.ashe.provisional, scope: "full-time employee jobs",
    sourceLabel: `ONS ASHE ${OFFICIAL.ashe.year}${OFFICIAL.ashe.provisional ? " (provisional)" : ""}, Table 14.7a`,
    url: OFFICIAL.ashe.url,
  };
}

function ses(role: string, country: string): OfficialFigure | null {
  const g = ISCO_MAP[role];
  const v = g && (OFFICIAL.ses.values as Record<string, Record<string, { mean: number; scope: string }>>)[g]?.[country];
  if (!v) return null;
  return {
    kind: "ses", value: v.mean, currency: "EUR", stat: "mean",
    group: (OFFICIAL.ses.groups as Record<string, string>)[g], groupCode: `ISCO-08 major group ${g.slice(2)}`,
    geo: country, year: OFFICIAL.ses.year, provisional: false, scope: v.scope,
    sourceLabel: `Eurostat Structure of Earnings Survey ${OFFICIAL.ses.year} (earn_ses22_49)`, url: OFFICIAL.ses.url,
  };
}

/** Official figure for a role page (EMEA-wide): the UK ASHE unit group, the
 *  only 4-digit occupation source we hold. */
export function officialForRole(role: string): OfficialFigure | null {
  return ashe(role);
}

/** Official figure for a role × country page: ASHE for the UK, else the
 *  country's SES major-group mean. */
export function officialForRoleCountry(role: string, country: string): OfficialFigure | null {
  return country === "United Kingdom" ? ashe(role) : ses(role, country);
}
