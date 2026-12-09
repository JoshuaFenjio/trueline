// Parse a broad free-text query ("senior software engineer berlin",
// "head of product", "ml zurich", "monzo") into role family + level + place,
// or a company. Pure (no data access) so it runs on the client for the
// type-ahead AND on the server in /search, which then applies the sample gates.
//
// Nothing is dropped silently: every word ends up in exactly one of
// role / level / place / company, the small STOPWORDS list, or `ignored` —
// and the destination page prints what matched and what was ignored.
import { classifyLevel, type Level } from "./levels";

export interface ParseOpts {
  roles: string[]; // canonical role_family values present in the data
  cities: { label: string }[]; // canonical city labels
  companies: { name: string; slug: string }[];
  countries?: string[]; // canonical country names
}
export interface Parsed {
  role?: string;
  level?: Level;
  /** The seniority words as typed ("lead", "head of") — for user-facing notes. */
  levelText?: string;
  city?: string;
  country?: string;
  companySlug?: string;
  /** Words that matched something, in query order, and words that didn't. */
  matched?: string[];
  ignored?: string[];
}

// Filler that carries no meaning in a salary search. Consumed quietly.
const STOPWORDS = new Set(["in", "at", "for", "the", "a", "an", "of", "salary", "salaries", "pay", "jobs", "job", "role", "roles", "average", "median", "how", "much", "does", "earn", "make", "what", "is", "uk", "europe", "emea", "and", "&", "-", "–"]);

// Seniority phrases, stripped before role matching. Which LEVEL they mean is
// decided by classifyLevel (lib/levels) — the same classifier the data uses —
// so "lead designer" searches the same Staff+ bucket the Lead ads sit in.
const LEVEL_PHRASES = [
  "senior vice president", "executive vice president", "vice president", "head of", "team lead", "team leader",
  "entry level", "entry-level", "mid level", "mid-level", "senior director", "senior manager",
  "senior", "sr", "snr", "junior", "jr", "graduate", "intermediate", "medior",
  "staff", "principal", "distinguished", "lead", "director", "vp", "svp", "evp", "chief", "head",
];

// keyword (word-boundary, lowercased) -> canonical role_family. Longer phrases
// first so "data scientist" wins over "data".
const SYNONYMS: [string, string][] = [
  // Most specific / longest phrases first so they win over the generic catches.
  // Families added on the 2026-12 audit.
  ["technical program manager", "Program Manager"], ["tpm", "Program Manager"],
  ["program manager", "Program Manager"], ["programme manager", "Program Manager"],
  ["project manager", "Project Manager"], ["projektmanager", "Project Manager"], ["projektleiter", "Project Manager"],
  ["site reliability", "Site Reliability Engineer"], ["sre", "Site Reliability Engineer"],
  ["solutions architect", "Solutions Architect"], ["solution architect", "Solutions Architect"],
  ["it support", "IT Support"], ["helpdesk", "IT Support"], ["help desk", "IT Support"], ["service desk", "IT Support"],
  ["revenue operations", "Revenue Operations"], ["revops", "Revenue Operations"], ["sales operations", "Revenue Operations"],
  ["sales manager", "Sales Manager"],
  ["growth marketing", "Growth"], ["growth marketer", "Growth"], ["growth manager", "Growth"],
  ["fraud", "Fraud & Risk"], ["risk analyst", "Fraud & Risk"], ["credit risk", "Fraud & Risk"],
  ["supply chain", "Supply Chain & Logistics"], ["logistics", "Supply Chain & Logistics"],
  ["procurement", "Procurement"], ["purchasing", "Procurement"],
  ["engineering manager", "Engineering Manager"], ["eng manager", "Engineering Manager"],
  ["product marketing", "Product Marketing"],
  ["machine learning", "ML/AI Engineer"], ["ml engineer", "ML/AI Engineer"],
  ["ai engineer", "ML/AI Engineer"], ["ml/ai", "ML/AI Engineer"],
  ["research scientist", "Research Scientist"], ["applied scientist", "Research Scientist"],
  ["data scientist", "Data Scientist"], ["data science", "Data Scientist"],
  ["data engineer", "Data Engineer"], ["analytics engineer", "Data Engineer"],
  ["data analyst", "Data Analyst"], ["business analyst", "Data Analyst"],
  ["security operations", "SecOps"], ["secops", "SecOps"],
  ["security engineer", "Security Engineer"],
  ["solutions engineer", "Solutions Engineer"], ["solution engineer", "Solutions Engineer"],
  ["sales engineer", "Solutions Engineer"], ["presales", "Solutions Engineer"], ["pre-sales", "Solutions Engineer"],
  ["software engineer", "Software Engineer"], ["full stack", "Software Engineer"], ["fullstack", "Software Engineer"],
  ["backend", "Backend"], ["back end", "Backend"], ["frontend", "Frontend"], ["front end", "Frontend"],
  ["mobile", "Mobile"], ["ios", "Mobile"], ["android", "Mobile"],
  ["devops", "DevOps/Platform"], ["sre", "DevOps/Platform"], ["platform", "DevOps/Platform"], ["infrastructure", "DevOps/Platform"],
  ["hardware", "Hardware/Embedded"], ["embedded", "Hardware/Embedded"], ["firmware", "Hardware/Embedded"],
  ["qa", "QA/Test"], ["test", "QA/Test"],
  ["product manager", "Product Manager"], ["designer", "Designer"], ["design", "Designer"],
  // Go-to-market
  ["account executive", "Account Executive"], ["account manager", "Account Manager"],
  ["sales development", "SDR/BDR"], ["sdr", "SDR/BDR"], ["bdr", "SDR/BDR"],
  ["business development", "BizDev/Partnerships"], ["partnerships", "BizDev/Partnerships"], ["partnership", "BizDev/Partnerships"],
  ["performance marketing", "Performance Marketing"], ["paid", "Performance Marketing"], ["seo", "Performance Marketing"],
  ["content", "Content"], ["copywriter", "Content"],
  ["brand", "Brand"], ["communications", "Brand"], ["events", "Brand"],
  ["marketing", "Marketing"], ["growth", "Marketing"],
  ["customer success", "Customer Success"], ["customer support", "Support"], ["support", "Support"],
  // Operations
  ["business operations", "BizOps"], ["bizops", "BizOps"], ["revops", "BizOps"], ["revenue operations", "BizOps"],
  ["strategy", "Strategy"], ["chief of staff", "Strategy"],
  ["consultant", "Consultant"], ["consulting", "Consultant"],
  ["executive assistant", "Office/EA"], ["office manager", "Office/EA"],
  ["operations", "Operations"],
  // Finance
  ["payroll", "Payroll"], ["fp&a", "FP&A"], ["financial planning", "FP&A"],
  ["accountant", "Accounting"], ["accounting", "Accounting"], ["finance", "Finance"],
  // Legal / people
  ["compliance", "Compliance"], ["regulatory", "Compliance"], ["risk", "Compliance"],
  ["legal", "Legal"], ["counsel", "Legal"],
  ["recruiter", "Recruiter/TA"], ["recruiting", "Recruiter/TA"], ["talent acquisition", "Recruiter/TA"], ["talent", "Recruiter/TA"],
  ["people", "People/HR"], ["hr", "People/HR"],
  // Generic single-word fallbacks last.
  ["security", "Security Engineer"], ["product", "Product Manager"],
  ["sales", "Account Executive"], ["ml", "ML/AI Engineer"], ["ai", "ML/AI Engineer"],
  ["swe", "Software Engineer"], ["engineer", "Software Engineer"],
  ["developer", "Software Engineer"], ["programmer", "Software Engineer"],
  // "Director of Engineering", "VP Engineering", "Head of Engineering".
  ["engineering", "Engineering Manager"],
];

const LEVELLED_ROLE_PHRASES: [string, string][] = [
  ["head of sales", "Sales Manager"], ["sales director", "Sales Manager"], ["director of sales", "Sales Manager"],
  ["vp sales", "Sales Manager"], ["vp of sales", "Sales Manager"], ["head of growth", "Growth"],
  ["head of procurement", "Procurement"], ["head of supply chain", "Supply Chain & Logistics"],
];

// Generic job nouns that belong to whichever role keyword matched ("frontend
// DEVELOPER", "devops ENGINEER") — consumed with the role, never "ignored".
const ROLE_NOUNS = ["engineers", "engineer", "developers", "developer", "dev", "programmer", "specialist"];

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = (x: string) => new RegExp(`(^|\\s)${esc(x)}($|\\s)`);

export function parseQuery(raw: string, opts: ParseOpts): Parsed {
  const q = raw.toLowerCase().trim().replace(/[,;]+/g, " ").replace(/\s+/g, " ");
  if (!q) return {};

  // Exact company name -> company page.
  const exact = opts.companies.find((c) => c.name.toLowerCase() === q);
  if (exact) return { companySlug: exact.slug, matched: [raw.trim()], ignored: [] };

  let rest = ` ${q} `;
  const take = (phrase: string) => { rest = rest.replace(` ${phrase} `, " "); };

  // Place: longest city, else longest country, found in the query.
  let city: string | undefined, country: string | undefined, placeWord = "";
  for (const c of opts.cities) {
    const cl = c.label.toLowerCase();
    if (cl.length >= 3 && wordRe(cl).test(q) && cl.length > placeWord.length) { city = c.label; placeWord = cl; }
  }
  if (!city) {
    for (const c of opts.countries || []) {
      const cl = c.toLowerCase();
      if (wordRe(cl).test(q) && cl.length > placeWord.length) { country = c; placeWord = cl; }
    }
  }
  if (placeWord) take(placeWord);

  // Level: classify the WHOLE query with the data's own classifier, then strip
  // the seniority words it used so they can't leak into role matching.
  const lv = classifyLevel(q);
  let level: Level | undefined = lv.explicit ? lv.level : undefined;
  const levelWords: string[] = [];
  if (level) {
    for (const ph of LEVEL_PHRASES) {
      while (wordRe(ph).test(rest.trim())) { take(ph); levelWords.push(ph); }
    }
  }

  // Role via synonyms on what's left. A few role names contain a level word
  // ("head of sales", "sales director") — matched on the raw query first so
  // the level strip can't turn them into a plain "sales" role.
  let role: string | undefined, roleWord = "";
  for (const [ph, rf] of LEVELLED_ROLE_PHRASES) {
    if (wordRe(ph).test(q) && opts.roles.includes(rf)) {
      role = rf;
      for (const w of ph.split(" ")) if (wordRe(w).test(rest.trim())) take(w);
      break;
    }
  }
  if (!role) for (const [kw, rf] of SYNONYMS) {
    if (wordRe(kw).test(rest.trim()) && opts.roles.includes(rf)) { role = rf; roleWord = kw; break; }
  }
  if (roleWord) {
    take(roleWord);
    for (const n of ROLE_NOUNS) while (wordRe(n).test(rest.trim())) take(n);
  }
  // A management-track level found via a role keyword ("engineering manager")
  // is the role, not a separate level — unless a level word was also typed.
  if (level && levelWords.length === 0) level = undefined;

  // Nothing role/place and it looks like a company name -> company page.
  if (!role && !city && !country) {
    const partial = opts.companies.find(
      (c) => c.name.toLowerCase().startsWith(q) || q.startsWith(c.name.toLowerCase())
    );
    if (partial) return { companySlug: partial.slug, matched: [raw.trim()], ignored: [] };
  }

  const ignored = rest.trim().split(" ").filter((w) => w && !STOPWORDS.has(w));
  const matched = [
    ...(level ? [level] : []), ...(role ? [role] : []), ...(city ? [city] : []), ...(country ? [country] : []),
  ];
  return { role, level, levelText: level ? levelWords.join(" ") : undefined, city, country, matched, ignored };
}

// Every free-text search goes through the server resolver, which applies the
// sample gates (role × level only when n >= 8) and reports what it matched.
export function searchHref(q: string, loc?: string): string {
  const p = new URLSearchParams({ q: q.trim() });
  if (loc) p.set("loc", loc);
  return `/search?${p.toString()}`;
}
