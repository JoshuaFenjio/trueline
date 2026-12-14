import type { Metadata } from "next";
import { Breadcrumbs, PillButton } from "@/components/blocks";
import { allPhotoCredits } from "@/lib/cityImages";
import { getLiveStats, getCountryIndex, getCityIndex, getRoleIndex, getLastRefreshed, isConfigured } from "@/lib/data";
import { JsonLd } from "@/components/Seo";
import { datasetLd, monthYear } from "@/lib/seo";
import { OFFICIAL, SOC_MAP, ISCO_MAP } from "@/lib/officialStats";
import { familyLabel } from "@/lib/roleNames";
import { DEV_SURVEY_META } from "@/lib/devSurvey";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Methodology",
  description:
    "How SalaryRadar builds its salary benchmarks: sources, base pay vs total comp, city-level data, sample gates, advertised vs offered, and how Pay Score works.",
  alternates: { canonical: "/methodology" },
};

const SECTIONS = [
  {
    id: "source",
    title: "Where the numbers come from",
    body: "Every figure is scraped from public job postings on companies’ own applicant tracking systems: Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee and Teamtailor. We read the salary a company published itself. Where a posting exposes structured pay fields we use those; otherwise we parse the range conservatively from the job description and drop anything ambiguous.",
  },
  {
    id: "window",
    title: "The last 12 months, open and closed",
    body: "Every median, sample gate, ranking, map and count is built from all ads we first saw in the last 12 months, whether still open or since filled. A role that was advertised in March and closed in May still tells you what that job paid. When an employer reposts the same job (same company, same title once punctuation and gender markers are stripped, same location, same advertised band), we count it once. ‘Latest postings’ lists are the exception: they only show ads that are open right now.",
  },
  {
    id: "base-not-tc",
    title: "Base salary, not total comp",
    body: "We report advertised base salary only. Bonuses, equity and benefits vary too much to compare honestly from a job ad, so we leave them out rather than guess. A base figure you can trust beats a total-comp number we invented.",
  },
  {
    id: "city-level",
    title: "Why city, not country",
    body: "Pay in London, Paris, Berlin and Warsaw differs enormously within one country once you leave the capital. We anchor every benchmark to the city on the posting where we can, and only fall back to the country when no city is given.",
  },
  {
    id: "sample-gates",
    title: "Sample gates: when we stay quiet",
    body: "We never show a median from a handful of postings. A role-and-city query needs at least 8 salaried postings from the last 12 months before we publish a number. Per-company medians need 3, per-city breakdowns need 5. Below the gate we say ‘not enough data yet’ instead of inventing a figure.",
  },
  {
    id: "advertised-vs-offered",
    title: "Advertised is not offered",
    body: "An advertised range is what a company is willing to state publicly. The offer you receive can land anywhere inside it, and occasionally outside. Treat these as market signal, not a promise. Verified salary submissions help close the gap between the two.",
  },
  {
    id: "who-pays",
    title: "How Pay Score works",
    body: "A company’s Pay Score is the percentile of its median advertised base against peers in the same sector, from 0 to 100. It is relative, not absolute: an 80 means ‘pays well for its sector’, not ‘pays the most in Europe’.",
  },
];

// Live dataset facts — the visible card and the Dataset JSON-LD are built from
// these same numbers, so the markup can never claim a count the page doesn't.
async function datasetFacts() {
  if (!isConfigured) return null;
  const [stats, countries, cities, roles, refreshed] = await Promise.all([
    getLiveStats(), getCountryIndex(), getCityIndex(), getRoleIndex(), getLastRefreshed(),
  ]);
  const f = {
    postings: stats.postings, salaried: stats.salaried, disclosed: stats.disclosed, companies: stats.companies,
    countries: countries.filter((c) => c.median != null).length,
    cities: cities.filter((c) => c.median != null).length,
    roles: roles.filter((r) => r.median != null && r.name !== "Other").length,
    refreshed, updated: monthYear(refreshed),
  };
  const description =
    `SalaryRadar's salary dataset: ${f.postings.toLocaleString("en-IE")} job ads posted in the last 12 months from ${f.companies.toLocaleString("en-IE")} employers across Europe, of which ${f.disclosed.toLocaleString("en-IE")} disclose pay and ${f.salaried.toLocaleString("en-IE")} carry an annual base salary usable for a median. ` +
    `Medians are published for ${f.roles} role families, ${f.countries} countries and ${f.cities} cities, each only once it has at least 8 salaried ads${f.updated ? `. Updated ${f.updated}` : ""}.`;
  return { ...f, description };
}

export default async function MethodologyPage() {
  const ds = await datasetFacts();
  return (
    <div className="mx-auto max-w-2xl pb-4">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Methodology" }]} /></div>
      <span className="eyebrow-pill mt-6"><span className="eyebrow">Methodology</span></span>
      <h1 className="t-h1 mt-5">How we know <span className="accent-italic">what&rsquo;s true.</span></h1>
      <p className="mt-4 text-lg leading-relaxed text-ink-muted">
        SalaryRadar is built to be honest about what it does and doesn&rsquo;t know. Here is exactly how the numbers are made.
      </p>

      <nav className="mt-8 flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="pill-btn">{s.title}</a>
        ))}
      </nav>

      <div className="mt-8 space-y-4">
        {SECTIONS.map((s, i) => (
          <section key={s.id} id={s.id} className="card scroll-mt-24">
            <div className="flex items-center gap-3">
              <span className="tnum flex h-7 w-7 items-center justify-center rounded-lg text-[13px] font-semibold" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>{i + 1}</span>
              <h2 className="text-[17px] font-semibold">{s.title}</h2>
            </div>
            <p className="mt-2.5 leading-relaxed text-ink-muted">{s.body}</p>
          </section>
        ))}
      </div>

      {ds && (
        <section id="dataset" className="card mt-8 scroll-mt-24" data-dataset>
          <h2 className="text-[17px] font-semibold">The dataset</h2>
          <p className="mt-2.5 leading-relaxed text-ink-muted">{ds.description}</p>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {([
              ["Job ads (12 months)", ds.postings], ["Disclose pay", ds.disclosed], ["Usable salaries", ds.salaried], ["Employers", ds.companies],
              ["Role families published", ds.roles], ["Countries published", ds.countries], ["Cities published", ds.cities],
            ] as [string, number][]).map(([k, v]) => (
              <div key={k}><dt className="text-[11px] text-ink-faint">{k}</dt><dd className="tnum mt-1 text-lg font-semibold">{v.toLocaleString("en-IE")}</dd></div>
            ))}
          </dl>
          <JsonLd data={datasetLd({
            name: "SalaryRadar European advertised salary dataset",
            description: ds.description, path: "/methodology", dateModified: ds.refreshed,
            variableMeasured: ["Median advertised annual base salary (EUR)", "Salary percentiles (P10, P25, P75, P90)", "Pay disclosure rate", "Salaried job-ad sample size"],
            spatialCoverage: "Europe",
            keywords: ["salary", "pay transparency", "job postings", "Europe", "salary benchmark"],
          })} />
        </section>
      )}

      <section id="official-statistics" className="card mt-8 scroll-mt-24">
        <h2 className="text-[17px] font-semibold">Official statistics: actual pay, shown alongside — never mixed in</h2>
        <div className="mt-2.5 space-y-3 leading-relaxed text-ink-muted">
          <p>
            Some role pages carry a separate, dashed card headed &ldquo;Official statistics&rdquo;. It shows what national statistics offices
            measure: the <em>actual</em> gross pay of <em>all</em> employees in an official occupation group, from employer surveys. Everything
            else on SalaryRadar is <em>advertised</em> base salary from ads posted in the last 12 months.
          </p>
          <p>The two differ for real reasons, so neither is &ldquo;right&rdquo;:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Advertised vs paid.</b> An ad states a range for a vacancy; a survey records what existing staff were paid.</li>
            <li><b>Base vs gross.</b> Official annual pay includes bonuses, overtime and incentive pay; our figures are base salary only.</li>
            <li><b>Who is covered.</b> Surveys cover every employer, public sector included; job ads over-represent companies that hire actively and publish pay.</li>
            <li><b>Timing.</b> Official data lags by one to four years; ads are live.</li>
            <li><b>Occupation codes are broader than job titles.</b> The UK&rsquo;s SOC 2020 groups are fairly close to a job; the EU survey only publishes ISCO-08 major groups, so one &ldquo;Professionals&rdquo; figure covers software engineers, lawyers and doctors alike — and as a mean, not a median.</li>
          </ul>
          <p>
            Official figures are never blended into any SalaryRadar median, sample gate, ranking, Pay Score or structured data.
            A role family gets a card only where the official occupation clearly is the same job; everything else stays unmapped.
          </p>
          <p className="text-[13px]">
            Sources: <a className="underline" href={OFFICIAL.ashe.url} target="_blank" rel="noopener noreferrer">ONS ASHE Table 14.7a, {OFFICIAL.ashe.year}{OFFICIAL.ashe.provisional ? " provisional" : ""}</a> (UK, median gross annual pay, full-time employee jobs, SOC 2020 4-digit) and{" "}
            <a className="underline" href={OFFICIAL.ses.url} target="_blank" rel="noopener noreferrer">Eurostat Structure of Earnings Survey {OFFICIAL.ses.year}, earn_ses22_49</a> (mean annual gross earnings, ISCO-08 major group, by country). Retrieved {OFFICIAL.retrieved}.
          </p>
          <details className="text-[13px]">
            <summary className="cursor-pointer text-ink">Role-family mapping</summary>
            <ul className="mt-2 space-y-0.5">
              {Object.entries(SOC_MAP).map(([fam, m]) => (
                <li key={fam}>{familyLabel(fam)} → SOC 2020 {m.code} ({(OFFICIAL.ashe.occupations as Record<string, { name: string }>)[m.code]?.name}){ISCO_MAP[fam] ? "; ISCO-08 major group 2 (Professionals)" : ""}</li>
              ))}
              <li>Every other role family: unmapped (no card).</li>
            </ul>
          </details>
        </div>
      </section>

      <section id="developer-survey" className="card mt-8 scroll-mt-24" data-dev-survey-method>
        <h2 className="text-[17px] font-semibold">Developer survey: self-reported pay, shown alongside — never mixed in</h2>
        <div className="mt-2.5 space-y-3 leading-relaxed text-ink-muted">
          <p>
            Some role pages carry a second dashed card, &ldquo;Developer survey (self-reported, YEAR)&rdquo;. It comes from the{" "}
            <a href={DEV_SURVEY_META.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">Stack Overflow Annual Developer Survey</a>{" "}
            ({DEV_SURVEY_META.years.join(", ")}): what developers told the survey they earn, not what an employer advertised.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Who counts.</b> Respondents in a European country who are employed full-time (part-time hours and full-time students are left out).</li>
            <li><b>What is measured.</b> Total annual compensation as reported (salary plus bonuses), so it runs differently from our base-only figures.</li>
            <li><b>Euros.</b> Euro-paid answers are used as given; the rest use the survey&rsquo;s own USD conversion, turned into euros at the same rate the survey applied to euro answers that year.</li>
            <li><b>Roles.</b> A survey job option is matched to one of our roles only when it is clearly the same job (e.g. &ldquo;Developer, back-end&rdquo; → Backend Engineer). Broad options such as &ldquo;Data scientist or machine learning specialist&rdquo; or &ldquo;Architect&rdquo; are not matched at all.</li>
            <li><b>Gate.</b> A figure shows only with at least {DEV_SURVEY_META.gate} matching respondents — the same bar as our own medians. Answers under €5,000 or over €1m a year are dropped as typos.</li>
          </ul>
          <p>These figures never feed any SalaryRadar median, sample gate, ranking, Pay Score or structured data.</p>
          <p className="text-[13px]">
            Contains information from the <a href={DEV_SURVEY_META.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{DEV_SURVEY_META.source}</a>,
            which is made available here under the <a href={DEV_SURVEY_META.licenceUrl} target="_blank" rel="noopener noreferrer" className="underline">{DEV_SURVEY_META.licence}</a>.
          </p>
        </div>
      </section>

      {allPhotoCredits().length > 0 && (
        <section className="mt-8">
          <h2 className="text-[15px] font-semibold">Photo credits</h2>
          <p className="mt-1 text-[13px] text-ink-muted">City and country hero photos via Unsplash (Unsplash License).</p>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">
            {allPhotoCredits().map((c, i) => (
              <span key={c.slug}>
                {i > 0 ? " · " : ""}
                <span className="capitalize text-ink-muted">{c.slug.replace(/-/g, " ")}</span>:{" "}
                {c.link ? <a href={c.link} target="_blank" rel="noopener noreferrer" className="hover:text-ink">{c.author}</a> : c.author}
              </span>
            ))}
          </p>
        </section>
      )}

      <section className="section-y">
        <div className="band-dark flex flex-col gap-6 p-8 md:flex-row md:items-center md:justify-between">
          <h2 className="text-xl font-bold text-white">See the honest numbers for yourself.</h2>
          <div className="flex gap-3"><PillButton href="/" light>Search the data</PillButton><PillButton href="/leaderboards" light>Leaderboards</PillButton></div>
        </div>
      </section>
    </div>
  );
}
