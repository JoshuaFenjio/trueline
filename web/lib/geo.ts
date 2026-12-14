// Geography normalization. Raw location strings are messy ("Berlin Office",
// "Munich - Berlin", "Spain (Remote)", "United Kingdom", "Milano"). We resolve
// each to a canonical { city, country } and keep a city -> country map.

// Canonical EMEA countries + aliases (ISO-2, informal names).
const COUNTRY_ALIASES: Record<string, string> = {
  uk: "United Kingdom", gb: "United Kingdom", "united kingdom": "United Kingdom",
  england: "United Kingdom", scotland: "United Kingdom", wales: "United Kingdom",
  "great britain": "United Kingdom", "republic of ireland": "Ireland",
  ireland: "Ireland", ie: "Ireland",
  de: "Germany", germany: "Germany", deutschland: "Germany",
  fr: "France", france: "France",
  es: "Spain", spain: "Spain", españa: "Spain",
  pt: "Portugal", portugal: "Portugal",
  it: "Italy", italy: "Italy", italia: "Italy",
  nl: "Netherlands", netherlands: "Netherlands", "the netherlands": "Netherlands",
  be: "Belgium", belgium: "Belgium",
  ch: "Switzerland", switzerland: "Switzerland",
  at: "Austria", austria: "Austria",
  dk: "Denmark", denmark: "Denmark",
  se: "Sweden", sweden: "Sweden",
  no: "Norway", norway: "Norway",
  fi: "Finland", finland: "Finland",
  pl: "Poland", poland: "Poland",
  cz: "Czechia", czechia: "Czechia", "czech republic": "Czechia",
  sk: "Slovakia", slovakia: "Slovakia",
  hu: "Hungary", hungary: "Hungary",
  ro: "Romania", romania: "Romania",
  bg: "Bulgaria", bulgaria: "Bulgaria",
  gr: "Greece", greece: "Greece",
  hr: "Croatia", croatia: "Croatia",
  si: "Slovenia", slovenia: "Slovenia",
  ee: "Estonia", estonia: "Estonia",
  lv: "Latvia", latvia: "Latvia",
  lt: "Lithuania", lithuania: "Lithuania",
  rs: "Serbia", serbia: "Serbia",
  ua: "Ukraine", ukraine: "Ukraine",
  lu: "Luxembourg", luxembourg: "Luxembourg",
  ge: "Georgia", georgia: "Georgia",
  mt: "Malta", malta: "Malta",
  cy: "Cyprus", cyprus: "Cyprus",
  ae: "United Arab Emirates", uae: "United Arab Emirates",
  "united arab emirates": "United Arab Emirates",
  il: "Israel", israel: "Israel",
  tr: "Turkey", turkey: "Turkey", türkiye: "Turkey",
  sa: "Saudi Arabia", "saudi arabia": "Saudi Arabia",
  eg: "Egypt", egypt: "Egypt",
  ma: "Morocco", morocco: "Morocco",
  za: "South Africa", "south africa": "South Africa",
  ng: "Nigeria", nigeria: "Nigeria",
  ke: "Kenya", kenya: "Kenya",
};

// City (normalized lowercase) -> canonical country.
const CITY_COUNTRY: Record<string, string> = {
  london: "United Kingdom", manchester: "United Kingdom", leeds: "United Kingdom",
  cardiff: "United Kingdom", edinburgh: "United Kingdom", glasgow: "United Kingdom",
  bristol: "United Kingdom", birmingham: "United Kingdom", cambridge: "United Kingdom",
  oxford: "United Kingdom", brighton: "United Kingdom", "milton keynes": "United Kingdom",
  dublin: "Ireland", cork: "Ireland",
  berlin: "Germany", munich: "Germany", hamburg: "Germany", frankfurt: "Germany",
  cologne: "Germany", stuttgart: "Germany", dusseldorf: "Germany", "düsseldorf": "Germany",
  leipzig: "Germany", "munich - berlin": "Germany",
  // German/local exonyms -> same market as their English name (see CITY_DISPLAY)
  "münchen": "Germany", "koeln": "Germany", "köln": "Germany", "nürnberg": "Germany",
  "nuernberg": "Germany", "frankfurt am main": "Germany",
  paris: "France", lyon: "France", marseille: "France", toulouse: "France",
  bordeaux: "France", nantes: "France", lille: "France", nice: "France",
  madrid: "Spain", barcelona: "Spain", valencia: "Spain", seville: "Spain",
  malaga: "Spain", bilbao: "Spain",
  lisbon: "Portugal", porto: "Portugal", lisboa: "Portugal",
  milan: "Italy", milano: "Italy", rome: "Italy", turin: "Italy", naples: "Italy",
  bologna: "Italy", salerno: "Italy", genoa: "Italy", genova: "Italy",
  amsterdam: "Netherlands", rotterdam: "Netherlands", utrecht: "Netherlands",
  "the hague": "Netherlands", eindhoven: "Netherlands",
  brussels: "Belgium", antwerp: "Belgium", ghent: "Belgium",
  zurich: "Switzerland", geneva: "Switzerland", basel: "Switzerland", lausanne: "Switzerland",
  "zürich": "Switzerland", "genève": "Switzerland", "genf": "Switzerland",
  vienna: "Austria", "wien": "Austria",
  copenhagen: "Denmark", aarhus: "Denmark", "københavn": "Denmark",
  stockholm: "Sweden", gothenburg: "Sweden", malmo: "Sweden", "göteborg": "Sweden",
  oslo: "Norway", bergen: "Norway",
  helsinki: "Finland", espoo: "Finland", tampere: "Finland",
  warsaw: "Poland", warszawa: "Poland", krakow: "Poland", "kraków": "Poland",
  wroclaw: "Poland", "wrocław": "Poland", gdansk: "Poland", "gdańsk": "Poland",
  poznan: "Poland",
  prague: "Czechia", praha: "Czechia", brno: "Czechia",
  bratislava: "Slovakia",
  budapest: "Hungary",
  bucharest: "Romania", cluj: "Romania",
  sofia: "Bulgaria",
  athens: "Greece", thessaloniki: "Greece",
  zagreb: "Croatia",
  ljubljana: "Slovenia",
  tallinn: "Estonia",
  riga: "Latvia",
  vilnius: "Lithuania", kaunas: "Lithuania",
  belgrade: "Serbia",
  luxembourg: "Luxembourg",
  tbilisi: "Georgia",
  valletta: "Malta",
  dubai: "United Arab Emirates", "abu dhabi": "United Arab Emirates",
  "tel aviv": "Israel", jerusalem: "Israel", haifa: "Israel",
  istanbul: "Turkey", ankara: "Turkey",
  cairo: "Egypt",
  casablanca: "Morocco", rabat: "Morocco",
  "cape town": "South Africa", johannesburg: "South Africa",
  lagos: "Nigeria", nairobi: "Kenya",
};

// Display-name aliases for cities (canonical spelling).
const CITY_DISPLAY: Record<string, string> = {
  milano: "Milan", genova: "Genoa", warszawa: "Warsaw", praha: "Prague",
  lisboa: "Lisbon", "munich - berlin": "Munich", "kraków": "Krakow",
  "wrocław": "Wroclaw", "düsseldorf": "Düsseldorf",
  // Exonyms -> English canonical so e.g. Wien and Vienna are one slice, not two.
  "wien": "Vienna", "münchen": "Munich", "köln": "Cologne", "koeln": "Cologne",
  "nürnberg": "Nuremberg", "nuernberg": "Nuremberg", "frankfurt am main": "Frankfurt",
  "zürich": "Zurich", "genève": "Geneva", "genf": "Geneva", "göteborg": "Gothenburg",
  "københavn": "Copenhagen",
};

// Work-mode strings are NOT places — they must not resolve to a city slice.
const REMOTE_TOKENS = ["remote", "europe", "emea", "anywhere", "worldwide", "global",
  "hybrid", "home office", "homeoffice", "home-office", "home", "remote work",
  "fully remote", "wfh", "work from home", "flexible"];

// Lowercased connectors/elisions that stay lowercase mid-name across EU spellings
// ("Frankfurt am Main", "Bourg-en-Bresse", "Cerdanyola del Vallès", "Gonfreville-l'Orcher").
const NAME_LOWER = new Set([
  "am", "an", "auf", "im", "ob", "zur", "zum", "vor",
  "de", "des", "du", "da", "di", "del", "della", "der", "den",
  "la", "le", "les", "el", "en", "et", "aux", "à", "y",
  "of", "on", "the", "upon", "and", "und", "aan", "sur", "van", "von", "ter", "te",
  "d", "l", // French elision: l'Orcher, d'Orgon
]);

// Diacritic-aware proper-casing for place names. The old ASCII \b\w version broke
// on non-ASCII letters ("gdańsk" -> "GdańSk", "zürich" -> "ZüRich"): \w never
// matches ń/ü, so the following letter looked like a new word start. Here we split
// on real separators (space, hyphen, slash, apostrophe), lowercase connectors when
// they are not the first token, leave already-well-formed tokens untouched (so
// "München", "İstanbul", "McMahon"-style names survive), and otherwise capitalize
// the first letter with locale-aware casing.
function titleCase(s: string): string {
  let wordIdx = 0;
  return s
    .split(/(\s+|[-/’'])/u)
    .map((part) => {
      if (part === "" || /^(\s+|[-/’'])$/u.test(part)) return part;
      const isFirst = wordIdx === 0;
      wordIdx++;
      const lower = part.toLocaleLowerCase();
      if (!isFirst && NAME_LOWER.has(lower)) return lower;
      // Already well-formed (one leading capital, no other capitals) → leave as-is.
      if (/^\p{Lu}[^\p{Lu}]*$/u.test(part)) return part;
      return lower.charAt(0).toLocaleUpperCase() + lower.slice(1);
    })
    .join("");
}

// Strip office/HQ suffixes, parentheticals, and everything after " - ".
export function cleanCityRaw(raw: string): string {
  let s = (raw || "").trim();
  s = s.replace(/\(.*?\)/g, " "); // drop "(Remote)" etc.
  s = s.split(" - ")[0]; // "Manchester - Main Office" -> "Manchester"
  s = s.replace(/\b(main office|head office|office|hq|headquarters)\b/gi, " ");
  s = s.replace(/[·,/|;].*$/, ""); // keep first segment ("London; Remote" -> "London")
  return s.replace(/\s+/g, " ").trim();
}

export interface Place {
  city: string | null;
  country: string | null;
  remote: boolean;
}

// Country-specific currencies — each pins a posting to exactly one EMEA country,
// so they are a reliable *last-resort* country signal when the location text
// (city/country field) is blank or unparseable. Excludes EUR (many countries)
// and USD (not EMEA-specific). Used only as a fallback, never overriding a
// city- or country-field match, so it can add attribution but never move a row.
const CURRENCY_COUNTRY: Record<string, string> = {
  GBP: "United Kingdom", SEK: "Sweden", NOK: "Norway", DKK: "Denmark",
  PLN: "Poland", CHF: "Switzerland", CZK: "Czechia", HUF: "Hungary",
  RON: "Romania", BGN: "Bulgaria", ISK: "Iceland", TRY: "Turkey",
  ILS: "Israel", ZAR: "South Africa", AED: "United Arab Emirates",
  SAR: "Saudi Arabia", EGP: "Egypt", MAD: "Morocco", UAH: "Ukraine",
  RSD: "Serbia", GEL: "Georgia",
};

// Resolve a posting's raw city/location/country into canonical { city, country }.
// rawCurrency is an optional country-of-last-resort: many EMEA postings arrive
// with no parseable city and a blank country field but a country-specific
// currency (SEK, GBP, PLN…) that alone identifies the market.
export function resolvePlace(rawCity: string | null, rawCountry: string | null, rawCurrency: string | null = null): Place {
  const cleaned = cleanCityRaw(rawCity || "");
  const key = cleaned.toLowerCase();

  // Country fallback: the country field first, then the currency.
  const fromField = rawCountry ? COUNTRY_ALIASES[rawCountry.trim().toLowerCase()] || null : null;
  const fromCurrency = rawCurrency ? CURRENCY_COUNTRY[rawCurrency.trim().toUpperCase()] || null : null;
  const fallbackCountry = fromField || fromCurrency;

  if (!cleaned || REMOTE_TOKENS.includes(key)) {
    return { city: null, country: fallbackCountry, remote: true };
  }
  // The "city" is actually a country name.
  if (COUNTRY_ALIASES[key]) {
    return { city: null, country: COUNTRY_ALIASES[key], remote: false };
  }
  // Work-mode words wrapped around a place ("Hybrid Paris", "Spain Remote",
  // "DE-Germany-Remote", "Remote in EMEA"): strip them and keep only what is
  // left if it is a place we know. An unknown remainder is never minted as a
  // city — it would become a "city" page named "Remote Europe".
  if (MODE_RE.test(cleaned)) {
    const remote = /remote/i.test(cleaned);
    const rest = cleaned.split(/[\s\-–—]+/).filter((t) => t && !MODE_WORD.has(t.toLowerCase()) && !/^[a-z]{2}$/i.test(t)).join(" ").toLowerCase();
    if (COUNTRY_ALIASES[rest]) return { city: null, country: COUNTRY_ALIASES[rest], remote };
    if (CITY_COUNTRY[rest] || CITY_DISPLAY[rest]) {
      return { city: CITY_DISPLAY[rest] || titleCase(rest), country: CITY_COUNTRY[CITY_DISPLAY[rest]?.toLowerCase() ?? rest] || CITY_COUNTRY[rest] || fallbackCountry || null, remote };
    }
    return { city: null, country: fallbackCountry, remote };
  }
  const country = CITY_COUNTRY[key] || fallbackCountry || null;
  const city = CITY_DISPLAY[key] || titleCase(cleaned);
  return { city, country, remote: false };
}

const MODE_RE = /(?<![\w])(remote(ly)?|hybrid|distributed|on-?site|in-office|100%)(?![\w])/i;
const MODE_WORD = new Set(["remote", "remotely", "hybrid", "distributed", "onsite", "on-site", "on", "site", "in-office", "office",
  "100%", "fully", "role", "or", "within", "in", "the", "based", "first", "friendly", "from", "anywhere"]);

// ---------------------------------------------------------------------------
// Region classification (mirrors pipeline.py classify_region). Splits a posting
// into office-segments on ; / | and, WITHIN each segment, checks US-state /
// non-EMEA locality BEFORE EMEA city names — so "Lake Zurich, Illinois" resolves
// to the US, not Switzerland. multiMarket = spans both an EMEA and a non-EMEA
// office (kept for EMEA candidates, but its non-EMEA-currency pay is excluded).
// ---------------------------------------------------------------------------
// Non-EMEA cities/countries (word-boundary; \b already stops "lima"⊂"Limassol",
// "peru"⊂"Perugia", "arlington"⊂"Darlington").
const NON_RE =
  /\b(united states|north america|americas?|us[- ]only|new york|brooklyn|san francisco|bay area|silicon valley|los angeles|san diego|san jose|palo alto|mountain view|menlo park|sunnyvale|santa clara|seattle|bellevue|austin|dallas|houston|boston|chicago|denver|boulder|atlanta|miami|arlington|philadelphia|phoenix|portland|nashville|raleigh|durham|charlotte|columbus|detroit|minneapolis|salt lake city|las vegas|san antonio|pittsburgh|kansas city|tampa|orlando|sacramento|irvine|washington|canada|toronto|vancouver|montreal|ottawa|calgary|edmonton|waterloo|ontario|quebec|british columbia|mexico|brazil|brasil|argentina|chile|colombia|peru|uruguay|venezuela|ecuador|latam|latin america|s[aã]o paulo|mexico city|buenos aires|bogota|lima|santiago|india|china|japan|singapore|australia|new zealand|hong kong|korea|taiwan|thailand|malaysia|indonesia|philippines|vietnam|apac|asia pacific|bangalore|bengaluru|mumbai|delhi|hyderabad|chennai|pune|gurgaon|beijing|shanghai|shenzhen|tokyo|osaka|sydney|melbourne|seoul|taipei|bangkok|jakarta|manila)\b/i;
// US state / Canadian province / non-EMEA country = a DISAMBIGUATOR. Hyphen-safe
// lookarounds so "maine" does not match "Maine-et-Loire".
const US_DISAMBIG_RE =
  /(?<![\w-])(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|west virginia|wisconsin|wyoming|ontario|quebec|québec|alberta|manitoba|saskatchewan|british columbia|nova scotia|new brunswick|newfoundland|prince edward island|yukon|nunavut|united states|usa|canada|north america|us[- ]only)(?![\w-])/i;
const US_PHRASE_RE = /\b(us|usa)\b|\bu\.s\.?a?\.?\b/i;
const NON_CC = new Set(["us", "ca", "mx", "br", "ar", "cl", "co", "pe", "uy", "ve",
  "ec", "in", "cn", "jp", "sg", "au", "nz", "hk", "kr", "tw", "th", "my", "id", "ph", "vn"]);

function wbRe(words: string[]): RegExp {
  return new RegExp("(?<![\\w-])(" + words
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\w-])", "i");
}
// EMEA country/region names (not cities) — an EMEA country overrides a stray
// US-state match in the same segment.
const EMEA_COUNTRY_RE = wbRe([
  ...Object.values(COUNTRY_ALIASES).map((s) => s.toLowerCase()),
  "europe", "emea", "middle east", "africa", "nordics", "benelux", "dach",
]);
// Any EMEA signal (countries + cities).
const EMEA_RE = wbRe([
  ...Object.values(COUNTRY_ALIASES).map((s) => s.toLowerCase()),
  ...Object.keys(CITY_COUNTRY), "europe", "emea", "middle east", "africa", "uk", "uae",
]);

type Seg = "EMEA" | "NONEMEA" | "MULTI" | "UNKNOWN";
function segRegion(seg: string): Seg {
  const l = seg.toLowerCase();
  const emeaCountry = EMEA_COUNTRY_RE.test(l);
  const emea = emeaCountry || EMEA_RE.test(l);
  const usDisambig = US_DISAMBIG_RE.test(l) || US_PHRASE_RE.test(l);
  const usLocal = usDisambig || NON_RE.test(l);
  if (usDisambig && !emeaCountry) return "NONEMEA";
  if (emea && usLocal) return "MULTI";
  if (emea) return "EMEA";
  if (usLocal) return "NONEMEA";
  return "UNKNOWN";
}

export interface RegionTag { region: "EMEA" | "NONEMEA" | "UNKNOWN"; multiMarket: boolean; }

export function classifyRegion(location: string | null, city: string | null, country: string | null): RegionTag {
  const text = [location, city].filter(Boolean).join(" ");
  const labels: Seg[] = text.split(/[;/|\n]/).map((s) => s.trim()).filter(Boolean).map(segRegion);
  const cc = (country || "").trim().toLowerCase();
  if (cc && COUNTRY_ALIASES[cc]) labels.push("EMEA");
  else if (NON_CC.has(cc)) labels.push("NONEMEA");
  else if (country) labels.push(segRegion(country));

  const hasE = labels.some((l) => l === "EMEA" || l === "MULTI");
  const hasN = labels.some((l) => l === "NONEMEA" || l === "MULTI");
  if (hasE && hasN) return { region: "EMEA", multiMarket: true };
  if (hasE) return { region: "EMEA", multiMarket: false };
  if (hasN) return { region: "NONEMEA", multiMarket: false };
  return { region: "UNKNOWN", multiMarket: false };
}

// ---------------------------------------------------------------------------
// Multi-country location strings.
//
// "Ireland; United Kingdom", "London / Berlin", "Germany, France, Spain" list
// several markets. cleanCityRaw never split on ";" (so the whole list became
// a 'city'), and on "," "/" "|" it kept only the first segment (so a
// London+Berlin ad was credited to London). A posting that names 2+ countries
// is multi-market: it must never resolve as a city — or be pinned to one
// country — anywhere on the site.
// ---------------------------------------------------------------------------
const SPLIT_RE = /\s*(?:;|\||\/|·|,|\band\b|&)\s*/i;

/** Distinct countries named in a raw location string (EMEA countries by name,
 *  EMEA cities via their country, non-EMEA places collapsed to "non-EMEA"). */
export function listedCountries(raw: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!raw) return out;
  for (const part of raw.replace(/\(.*?\)/g, " ").split(SPLIT_RE)) {
    const seg = part.replace(/\b(main office|head office|office|hq|headquarters|remote|hybrid|on-?site)\b/gi, " ").replace(/\s+/g, " ").trim().toLowerCase();
    // Two-letter tokens are ambiguous inside a list ("Frosinone, FR, Italy" —
    // FR is the Italian province, not France), so they never count.
    if (seg.length <= 2) continue;
    const c = COUNTRY_ALIASES[seg] || CITY_COUNTRY[seg];
    if (c) { out.add(c); continue; }
    if (segRegion(seg) === "NONEMEA") out.add("non-EMEA");
  }
  return out;
}

/** True when a location lists two or more countries. */
export function isMultiCountry(...raws: (string | null | undefined)[]): boolean {
  return raws.some((r) => listedCountries(r).size >= 2);
}
