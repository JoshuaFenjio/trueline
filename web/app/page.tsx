import Link from "next/link";
import { redirect } from "next/navigation";
import {
  getLiveStats, getFilterOptions, getSectors, getCompaniesBoard,
  getCityMapData, getSectorCounts, getRoleIndex,
  getEuropePayData, getHomeComposition, getHeroBand, topCountryFinding, searchSalaries, isConfigured,
  pickSpotlightRole, getWeeklyTrends, getCommunityActivity, SUBMISSION_COUNT_MIN,
} from "@/lib/data";
import type { Metadata } from "next";
import { SearchForm } from "@/components/SearchForm";
import { SmartSearch } from "@/components/SmartSearch";
import { TopCompaniesRanking, TopCitiesRanking } from "@/components/HomeRankings";
import { HeroIllustration } from "@/components/HeroIllustration";
import { Flag } from "@/components/Flag";
import { MeasureBar } from "@/components/MeasureBar";
import { ShareButton } from "@/components/ShareButton";
import { Card, Stat, GhostLink } from "@/components/ui";
import { EuropePayMap } from "@/components/EuropePayMap";
import { RolePicker } from "@/components/RolePicker";
import { familyLabel } from "@/lib/roleNames";
import { CommunityActivity } from "@/components/CommunityActivity";
import { LensCard } from "@/components/blocks";
import { CompanyLogo } from "@/components/CompanyLogo";
import { SectionHeader, LinkedSectionHeader, ArrowLink } from "@/components/blocks";
import { Icon } from "@/components/icons";
import { EmailCapture } from "@/components/EmailCapture";
import { parseQuery } from "@/lib/parseQuery";
import { WATCHLIST } from "@/lib/watchlist";
import { eur, eurK, slugify } from "@/lib/format";
import { JsonLd } from "@/components/Seo";
import { organizationLd, websiteLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

function sliceLabel(role: string, level: string, city: string): string {
  const parts = [role === "Any" ? "All roles" : role];
  if (level !== "Any") parts.push(level);
  parts.push(city);
  return parts.join(" · ");
}

// Per-query OG so a shared search URL previews the headline stat on LinkedIn.
export async function generateMetadata({
  searchParams,
}: {
  searchParams: { role?: string; level?: string; city?: string; base?: string };
}): Promise<Metadata> {
  const hasQuery = Boolean(searchParams.role || searchParams.city || searchParams.level);
  if (!isConfigured) return { alternates: { canonical: "/" } };
  if (!hasQuery) {
    const comp = await getHomeComposition();
    return {
      alternates: { canonical: "/" },
      title: { absolute: `SalaryRadar: Europe salary benchmarks ${new Date().getUTCFullYear()} · ${eur(comp.emeaMedian)} European median` },
      description: `Real salary benchmarks from ads posted in the last 12 months across Europe: an European median advertised base of ${eur(comp.emeaMedian)} from ${comp.salaried.toLocaleString("en-IE")} salaried ads. Search by role, level and city.`,
    };
  }
  const r = await searchSalaries({ role: searchParams.role, level: searchParams.level, city: searchParams.city });
  const slice = sliceLabel(r.role, r.level, r.city);
  if (!r.enough || !r.spread) {
    return { title: `${slice} salary · SalaryRadar`, alternates: { canonical: "/" }, robots: { index: false, follow: true } };
  }
  const figure = `${eurK(r.spread.median)} median`;
  const title = `${slice}: ${figure} · SalaryRadar`;
  const og = `/og?kicker=${encodeURIComponent(slice)}&title=${encodeURIComponent(figure)}&value=${encodeURIComponent(`${r.n} salaried postings`)}`;
  return {
    title,
    alternates: { canonical: "/" },
    // On-site search results: not indexed (they duplicate the real role×city
    // pages), but links are followed.
    robots: { index: false, follow: true },
    description: `${slice}: ${figure} base, from ${r.n} salaried job ads posted in the last 12 months. Real European salary benchmarks.`,
    openGraph: { title, images: [og] },
    twitter: { card: "summary_large_image", title, images: [og] },
  };
}

export default async function Home({
  searchParams,
}: {
  searchParams: { role?: string; level?: string; city?: string; base?: string; q?: string };
}) {
  if (!isConfigured) return <NotConfigured />;

  const [stats, options, sectors, board, mapData, sectorCounts, roleIdx, europe, comp, weekly, community] = await Promise.all([
    getLiveStats(), getFilterOptions(), getSectors(), getCompaniesBoard(),
    getCityMapData(), getSectorCounts(), getRoleIndex(),
    getEuropePayData(), getHomeComposition(), getWeeklyTrends(), getCommunityActivity(),
  ]);
  // Country-spotlight band features a role that rotates every 3 days (see
  // pickSpotlightRole) so the homepage stays fresh with no manual curation.
  const spotlightRole = pickSpotlightRole(europe);
  const heroBand = await getHeroBand(spotlightRole);
  // Per-role top-country findings for the map insight card, computed at build
  // time from the pay data (never hand-written). Keyed by role, incl. "All roles".
  const findings: Record<string, ReturnType<typeof topCountryFinding>> = {};
  for (const [roleKey, rp] of Object.entries(europe.data)) findings[roleKey] = topCountryFinding(rp);
  const boardSlugs = new Set(board.map((c) => c.slug));
  const companyList = [
    ...board.map((c) => ({ name: c.company, slug: c.slug })),
    // famous watchlist names so a search for "Uber" finds its honest page
    ...WATCHLIST.filter((w) => !boardSlugs.has(slugify(w.name))).map((w) => ({ name: w.name, slug: slugify(w.name) })),
  ];
  const countryNames = europe.data["All roles"].countries.map((c) => c.country).sort();
  const topSectors = sectorCounts.filter((s) => s.sector !== "Other").slice(0, 6);
  const topRoles = [...roleIdx].filter((r) => r.name !== "Other").sort((a, b) => b.n - a.n).slice(0, 5);

  // Free-text ?q= (old links, the WebSite SearchAction) goes through the one
  // resolver, which applies the gates and reports what matched.
  if (searchParams.q) redirect(`/search?q=${encodeURIComponent(searchParams.q)}`);
  // Free-text nav search (?q=) → parse to role/city, else fall through.
  const parsed = searchParams.q ? parseQuery(searchParams.q, { roles: options.roles, cities: options.cities, companies: companyList }) : null;
  const role = searchParams.role ?? parsed?.role;
  const city = searchParams.city ?? parsed?.city;
  const hasQuery = Boolean(role || city || searchParams.level || searchParams.base);
  const result = hasQuery
    ? await searchSalaries({
        role, level: searchParams.level, city,
        base: searchParams.base ? Number(searchParams.base) : undefined,
      })
    : null;

  return (
    <div className="pb-4">
      {/* Page canvas matched to the hero artwork's cream — see .home-canvas. */}
      <div className="home-canvas" aria-hidden="true" />
      <JsonLd data={organizationLd()} />
      <JsonLd data={websiteLd()} />

      {/* Hero — two columns: search-led text left (45%), illustration right
          (55%). The illustration is hidden below 1024px and the hero falls back
          to a single text column. */}
      {/* grid-cols-1 / minmax(0,…) rather than bare auto tracks: an auto track
          sizes to max-content, which let the eyebrow pill and the search
          selects push the column past the viewport at 375. */}
      <section className="grid grid-cols-1 items-center gap-10 pt-10 md:pt-14 lg:grid-cols-[minmax(0,45fr)_minmax(0,55fr)] lg:gap-12">
        <div>
          <p className="text-[13px] leading-relaxed text-ink-faint">
            <span className="font-medium text-ink-muted">Salary data from ads posted in the last 12 months</span>
            {" · "}<span className="font-semibold text-ink">{stats.companies.toLocaleString()}</span> companies
            {" · "}<span className="font-semibold text-ink">{stats.titles.toLocaleString()}</span> distinct job titles
            {" · "}<span className="font-semibold text-ink">{countryNames.length}</span> countries
          </p>
          <h1 className="t-h1 mt-5 max-w-xl">
            Know what Europe{" "}
            <span className="accent-italic">actually</span> pays.
          </h1>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-ink-muted">
            Real base salaries from job ads posted in the last 12 months across Europe.
          </p>

          <div className="mt-7">
            <SmartSearch roles={options.roles} cities={options.cities} companies={companyList} countries={countryNames} />
          </div>

          {/* Popular searches — real top roles by volume */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-ink-faint">Popular searches:</span>
            {topRoles.slice(0, 5).map((r) => (
              <Link key={r.slug} href={`/roles/${r.slug}`} className="rounded-full border px-3 py-1.5 text-[13px] text-ink-muted transition-colors hover:border-[var(--border-strong)] hover:text-ink" style={{ background: "var(--surface-1)" }}>{familyLabel(r.name)}</Link>
            ))}
          </div>

          <details className="group mt-3">
            <summary className="arrow-link flex w-max cursor-pointer list-none items-center gap-1 text-xs">
              Browse all <span className="arw transition-transform group-open:rotate-90">→</span>
            </summary>
            <div className="mt-4 space-y-4">
              <SearchForm roles={options.roles} cities={options.cities} current={{ role, city, level: searchParams.level, base: searchParams.base }} compact />
              <div>
                <div className="mb-2 text-xs text-ink-faint">Sectors</div>
                <div className="flex flex-wrap gap-2">
                  {topSectors.map((s) => (
                    <Link key={s.sector} href={`/companies?sector=${encodeURIComponent(s.sector)}`} className="rounded-full border px-3 py-1 text-sm text-ink-muted transition-colors hover:text-ink" style={{ background: "var(--surface-1)" }}>
                      {s.sector} <span className="tnum text-xs text-ink-faint">{s.n}</span>
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-2 text-xs text-ink-faint">Roles</div>
                <div className="flex flex-wrap gap-2">
                  {[...roleIdx].filter((r) => r.name !== "Other").sort((a, b) => b.n - a.n).slice(0, 14).map((r) => (
                    <Link key={r.slug} href={`/roles/${r.slug}`} className="rounded-full border px-3 py-1 text-sm text-ink-muted transition-colors hover:text-ink" style={{ background: "var(--surface-1)" }}>{familyLabel(r.name)}</Link>
                  ))}
                </div>
              </div>
            </div>
          </details>
        </div>

        {/* Right column — the artwork with live stat cards floating over it.
            Sits directly on the page background (no card, border or shadow) so
            its cream edge blends into --bg. Hidden below 1024px. */}
        <div className="hidden lg:block">
          <HeroIllustration comp={comp} />
        </div>
      </section>

      {/* Country stat band — median base for a fixed reference slice, per country,
          from live gated data. Horizontal-scroll on mobile. */}
      {heroBand.cells.length > 0 && (
        <section className="mt-8 md:mt-10">
          <div className="card overflow-hidden !p-0">
            <div className="flex flex-col md:flex-row md:items-stretch">
              <div className="shrink-0 border-b p-5 md:w-60 md:border-b-0 md:border-r" style={{ borderColor: "var(--border)" }}>
                <div className="eyebrow">Country spotlight</div>
                <div className="t-h3 mt-1.5">
                  <Link href={`/roles/${slugify(heroBand.role)}`} className="hover:text-[var(--accent)]">{familyLabel(heroBand.role)}</Link>
                </div>
                <div className="text-[13px] text-ink-muted">Median advertised base · {heroBand.level} · 8+ salaried ads per country · new role family every 3 days</div>
              </div>
              <div className="flex gap-0 overflow-x-auto md:flex-1">
                {heroBand.cells.map((c) => (
                  <Link
                    key={c.country}
                    href={`/locations/country/${slugify(c.country)}`}
                    className="flex min-w-[136px] flex-1 flex-col gap-1.5 border-l p-5 transition-colors first:border-l-0 hover:bg-[var(--band)] md:border-l"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <span className="flex items-center gap-2">
                      <Flag country={c.country} />
                      <span className="truncate text-sm">{c.country}</span>
                    </span>
                    <span className="tnum text-lg font-semibold">{eur(c.median)}</span>
                    <span className="tnum text-[11px] text-ink-faint">{c.n} salaried ads</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* This week on SalaryRadar — 3 live-computed cards over the last 7 days,
          each gated and n-labelled. Cards that clear no gate are omitted. */}
      {(weekly.topRole || weekly.topCompany || weekly.mover) && (
        <section className="mt-8 md:mt-10">
          <SectionHeader kicker="Live · last 7 days" title="This week on SalaryRadar" />
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {weekly.topRole && (
              <Link href={`/roles/${weekly.topRole.slug}`} className="card card-hover !p-5">
                <div className="text-[11px] text-ink-faint">Highest-median role family</div>
                <div className="mt-1 truncate font-semibold">{familyLabel(weekly.topRole.role)}</div>
                <div className="tnum mt-2 text-2xl font-semibold">{eur(weekly.topRole.median)}</div>
                <div className="tnum mt-1 text-[11px] text-ink-faint">median · {weekly.topRole.n} salaried ads this week</div>
              </Link>
            )}
            {weekly.topCompany && (
              <Link href={`/companies/${weekly.topCompany.slug}`} className="card card-hover !p-5">
                <div className="text-[11px] text-ink-faint">Highest-median employer</div>
                <div className="mt-1 flex items-center gap-2"><CompanyLogo name={weekly.topCompany.company} size={22} /><span className="truncate font-semibold">{weekly.topCompany.company}</span></div>
                <div className="tnum mt-2 text-2xl font-semibold">{eur(weekly.topCompany.median)}</div>
                <div className="tnum mt-1 text-[11px] text-ink-faint">median · {weekly.topCompany.n} salaried ads this week</div>
              </Link>
            )}
            {weekly.mover && (
              <Link href={`/roles/${weekly.mover.slug}`} className="card card-hover !p-5">
                <div className="text-[11px] text-ink-faint">Most new job ads</div>
                <div className="mt-1 truncate font-semibold">{familyLabel(weekly.mover.role)}</div>
                <div className="tnum mt-2 text-2xl font-semibold">+{weekly.mover.n}</div>
                <div className="tnum mt-1 text-[11px] text-ink-faint">new job ads · last 7 days</div>
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Lens cards — the mockup's primary navigation row. Every count is live:
          nothing here is a placeholder. */}
      <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 md:mt-10">
        <LensCard href="/roles" kicker="Roles" title="Salaries by role" line={`${roleIdx.filter((r) => r.name !== "Other" && r.median != null).length} role families benchmarked across Europe.`} accent />
        <LensCard href="/locations" kicker="Cities" title="Salaries by city" line={`${mapData.cities.length} cities with enough ads to rank.`} />
        <LensCard href="/locations/countries" kicker="Countries" title="Salaries by country" line={`${countryNames.length} markets, compared on median base.`} />
        <LensCard href="/companies" kicker="Companies" title="The Pay Index" line={`${board.length} employers scored against their sector.`} />
        <LensCard href="/compare" kicker="Compare" title="Side by side" line="Put two or three employers against each other." />
      </section>

      {/* Recently added by the community — APPROVED submissions only, shown as
          bands. Renders nothing at all until 3 approved entries exist, so it
          can never read as "the community" on the strength of one person. */}
      <CommunityActivity entries={community} className="mt-8 md:mt-10" />

      {/* Search answer view. Order: facts strip → pay by company → pay by city →
          country table+map. One role picker (URL-driven) drives the whole view. */}
      {result !== null && (() => {
        const roleLabel = result.role === "Any" ? "All roles" : result.role;
        // Display name; roleLabel stays the canonical key for data lookups + URLs.
        const roleDisplay = result.role === "Any" ? "All role families" : familyLabel(result.role);
        const roleRp = europe.data[roleLabel] ?? europe.data["All roles"];
        return (
          <section id="results" className="mx-auto mt-10 max-w-5xl scroll-mt-20">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <SectionHeader kicker="Across Europe" title={`${roleDisplay} pay`} />
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-ink-faint">Role</label>
                <RolePicker roles={europe.roles} role={roleLabel} city={result.city} />
              </div>
            </div>

            {/* Facts strip */}
            <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
              {[
                { label: "Top-paying employer", value: result.topPayers[0]?.company ?? "—" },
                { label: "European median advertised base", value: eur(roleRp.emeaMedian) },
                { label: "Sample size", value: `${result.advertisedN} salaried ads` },
              ].map((f) => (
                <div key={f.label}>
                  <div className="tnum text-lg font-semibold">{f.value}</div>
                  <div className="text-[11px] text-ink-faint">{f.label}</div>
                </div>
              ))}
            </div>

            {/* Headline median + your position */}
            <div className="mt-8">
              {!result.enough ? <NotEnough result={result} /> : <Results result={result} />}
            </div>

            {/* [Role] pay by company — ranked, logos, 3+ postings gate */}
            {result.topPayers.length > 0 && (
              <section className="mt-14">
                <SectionHeader kicker="Employers" title={`${roleDisplay} pay by company`} sub="Median advertised base for this role, per company. Shown at 3+ postings." />
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {result.topPayers.map((c, i) => (
                    <Link key={c.slug} href={`/companies/${c.slug}`} className="card card-hover flex items-center gap-3 !p-4">
                      <span className="tnum w-5 shrink-0 text-right text-sm text-ink-faint">{i + 1}</span>
                      <CompanyLogo name={c.company} size={32} />
                      <span className="min-w-0 flex-1 truncate font-medium">{c.company}</span>
                      <span className="shrink-0 text-right">
                        <span className="tnum font-semibold">{eur(c.midpoint)}</span>
                        <span className="tnum ml-1.5 text-xs text-ink-faint">n={c.n}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Top paying cities — 8+ postings gate */}
            {result.acrossCities.length > 0 && (
              <section className="mt-14">
                <SectionHeader kicker="Geography" title="Top paying cities" sub="Median advertised base for this role, by city. Shown at 8+ postings." />
                <div className="card mt-5 overflow-hidden !p-0">
                  <ol>
                    {result.acrossCities.map((c, i) => (
                      <li key={c.cityKey} className="border-t first:border-t-0" style={{ borderColor: "var(--border)" }}>
                        <Link href={`/locations/${slugify(c.city)}`} className="flex h-12 items-center gap-3 px-4 transition-colors hover:bg-[var(--band)]">
                          <span className="tnum w-5 text-right text-sm text-ink-faint">{i + 1}</span>
                          <span className="min-w-0 flex-1 truncate">{c.city}</span>
                          <span className="tnum mr-3 text-xs text-ink-faint">n={c.n}</span>
                          <span className="tnum font-semibold">{eur(c.median)}</span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            )}

            {/* Country table + map */}
            <section className="mt-14">
              <SectionHeader kicker="Across Europe" title={`${roleDisplay} pay by country`} />
              <div className="surface mt-5 rounded-card p-5">
                <EuropePayMap data={europe} withTable hideRoleSelect initialRole={roleLabel} highlightCountry={result.city} />
              </div>
            </section>
          </section>
        );
      })()}

      {/* Europe pay map — three columns: table · map · insight. Hidden while a
          search result is shown (that view already renders a country table+map,
          so this would be a duplicate second map). */}
      {result === null && (
        <section className="band section-y mt-16">
          <div className="flex items-end justify-between gap-4">
            <SectionHeader kicker="Geography" title="The Europe pay map" />
            <span className="hidden md:block"><ArrowLink href="/locations/countries">Explore countries</ArrowLink></span>
          </div>
          <div className="mt-8">
            <EuropePayMap data={europe} triptych findings={findings} spark={comp.spark} />
          </div>
        </section>
      )}

      {/* Top companies — interactive */}
      {board.length > 0 && (
        <section className="mt-16 py-14">
          <div className="flex items-end justify-between gap-4">
            <LinkedSectionHeader
              href="/leaderboards#overall"
              icon={<Icon.building size={15} />}
              kicker="Employers"
              title="Top companies"
              sub="Who pays above their sector peers, ranked by Pay Score across Europe."
            />
            <span className="hidden md:block"><ArrowLink href="/companies">View full ranking</ArrowLink></span>
          </div>
          <div className="mt-6">
            <TopCompaniesRanking
              companies={board.map((c) => ({ company: c.company, slug: c.slug, sector: c.sector, payScore: c.payScore }))}
              sectors={sectors}
            />
          </div>
          <div className="mt-6 md:hidden"><ArrowLink href="/companies">View full ranking</ArrowLink></div>
        </section>
      )}

      {/* Top-paying cities */}
      {mapData.cities.length > 0 && (
        <section className="band mt-16 py-14">
          <div className="flex items-end justify-between gap-4">
            <LinkedSectionHeader
              href="/leaderboards#cities"
              icon={<Icon.pin size={15} />}
              kicker="Cities"
              title="Top-paying cities"
              sub="Median advertised base salary, city by city, against the European median."
            />
            <span className="hidden md:block"><ArrowLink href="/locations">Explore cities</ArrowLink></span>
          </div>
          <div className="mt-6">
            <TopCitiesRanking cities={mapData.cities} countries={countryNames} emeaMedian={mapData.emeaMedian} />
          </div>
          <div className="mt-6 md:hidden"><ArrowLink href="/locations">Explore cities</ArrowLink></div>
        </section>
      )}

      {/* Employer CTA — whole band is one link to /for-companies. icon · copy · arrow */}
      <section className="section-y">
        <Link
          href="/for-companies"
          className="band-dark group flex items-center gap-5 p-6 transition-[filter] hover:brightness-[1.08] md:gap-6 md:p-8"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }} aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold tracking-tight text-white md:text-2xl">Hiring? Benchmark your pay against your sector.</h2>
            <p className="mt-1.5 text-[14px] leading-relaxed" style={{ color: "rgba(255,255,255,.72)" }}>
              Live base-pay data by role and city — real market ranges, directive-ready, with a transparency score.
            </p>
          </div>
          <span className="arw shrink-0 text-2xl text-white transition-transform group-hover:translate-x-1" aria-hidden="true">→</span>
        </Link>
      </section>
    </div>
  );
}

function Results({ result }: { result: Awaited<ReturnType<typeof searchSalaries>> }) {
  const sp = result.spread!;
  const you = result.base;
  const below = result.baseDelta != null && result.baseDelta < 0;
  const tone = below ? "var(--ember)" : "var(--mint)";

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium">
            {result.role === "Any" ? "All roles" : result.role}
            {result.level !== "Any" && <span className="text-ink-muted"> · {result.level}</span>}
            <span className="text-ink-muted"> · {result.city}</span>
          </h2>
          <div className="flex items-center gap-3">
            <span className="tnum text-sm text-ink-faint">n = {result.n}</span>
            <ShareButton />
          </div>
        </div>
        <div className="mt-2 flex items-end gap-3">
          <div className="tnum text-4xl font-semibold md:text-5xl">{eur(sp.median)}</div>
          <div className="pb-1 text-sm text-ink-faint">median base / year</div>
        </div>
        <MeasureBar spread={sp} you={you} />
        {you != null && result.baseDelta != null ? (
          <p className="text-base">
            You&rsquo;re{" "}
            <span className="tnum font-semibold" style={{ color: tone }}>{eur(Math.abs(result.baseDelta))} {below ? "below" : "above"}</span>{" "}
            the median, around the <span className="tnum font-semibold">{ordinal(result.basePercentile!)}</span> percentile.
          </p>
        ) : (
          <p className="text-ink-muted">
            Half of these roles advertise between <span className="tnum text-ink">{eurK(sp.p25)}</span> and <span className="tnum text-ink">{eurK(sp.p75)}</span>.
          </p>
        )}
        {result.verifiedMedian && (
          <p className="mt-3 text-sm" style={{ color: "var(--mint)" }}>
            Verified <span className="tnum font-semibold">{eur(result.verifiedMedian)}</span> median from{" "}
            {result.verifiedN >= SUBMISSION_COUNT_MIN ? <><span className="tnum">{result.verifiedN}</span> submitted salaries</> : "employee submissions"}
          </p>
        )}
      </Card>

      <Card>
        <div className={`grid grid-cols-2 gap-5 ${result.verifiedN >= SUBMISSION_COUNT_MIN ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
          <Stat label="Salaried job ads analysed" value={<span className="tnum">{result.advertisedN}</span>} />
          {result.verifiedN >= SUBMISSION_COUNT_MIN && <Stat label="Verified employee submissions" value={<span className="tnum">{result.verifiedN}</span>} />}
          <Stat label="Middle 50% of ads (P25–P75)" value={<span className="tnum">{eurK(sp.p25)}–{eurK(sp.p75)}</span>} />
          <Stat label="Full range (P10–P90)" value={<span className="tnum">{eurK(sp.p10)}–{eurK(sp.p90)}</span>} />
        </div>
      </Card>


      <Card>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-sm font-medium">Get notified when this benchmark updates</div>
            <div className="text-xs text-ink-faint">We refresh from live job boards. One email when this role and city moves.</div>
          </div>
          <div className="md:w-80"><EmailCapture source="candidate" cta="Notify me" placeholder="you@email.com" /></div>
        </div>
      </Card>
    </div>
  );
}

function NotEnough({ result }: { result: Awaited<ReturnType<typeof searchSalaries>> }) {
  const pctv = Math.min(100, (result.n / 8) * 100);
  return (
    <Card className="text-center">
      <div className="text-[11px] text-ink-faint">Gated · sample too small</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight">Not enough recent data yet</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
        We track <span className="tnum text-ink">{result.n}</span> salaried posting{result.n === 1 ? "" : "s"} for{" "}
        {result.role === "Any" ? "this search" : result.role}{result.city !== "Europe" ? ` in ${result.city}` : ""}. We show a median at <span className="tnum text-ink">8</span>.
      </p>
      <div className="mx-auto mt-5 h-2 max-w-xs overflow-hidden rounded-full" style={{ background: "var(--surface-3)" }}>
        <div className="h-full rounded-full gradient-bg" style={{ width: `${pctv}%` }} />
      </div>
      <div className="mt-5 flex justify-center gap-3">
        <GhostLink href="/#results">Broaden search</GhostLink>
        <GhostLink href="/add">Add your salary</GhostLink>
      </div>
    </Card>
  );
}

function NotConfigured() {
  return (
    <div className="py-24 text-center">
      <h1 className="text-2xl font-semibold">SalaryRadar</h1>
      <p className="mx-auto mt-3 max-w-md text-ink-muted">
        Supabase isn&rsquo;t configured. Set <code className="tnum">SUPABASE_URL</code> and <code className="tnum">SUPABASE_ANON_KEY</code> in <code className="tnum">web/.env.local</code>.
      </p>
    </div>
  );
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
