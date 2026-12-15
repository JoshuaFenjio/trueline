import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getRoleHub, roleFromSlug, getRoleFamilies, getLastRefreshed, getRolePayMap, getRoleLatest, getRolePostingsByCountry, getRolePlaceIndex, getRoleIndex, getBoardDisclosure } from "@/lib/data";
import { SectionHeader, RankTable, toPayVMs, LevelLadder, TrendBadge, GatedState, Breadcrumbs, PillButton } from "@/components/blocks";
import { MeasureBar } from "@/components/MeasureBar";
import { DensityCurve } from "@/components/DensityCurve";
import { ShareButton } from "@/components/ShareButton";
import { FollowButton } from "@/components/FollowButton";
import { PostingList } from "@/components/PostingList";
import { RolePayMap } from "@/components/RolePayMap";
import { Flag } from "@/components/Flag";
import { Icon } from "@/components/icons";
import { roleBlurb, roleIconName } from "@/lib/roleBlurbs";
import { levelSlug, isManagementLevel } from "@/lib/levels";
import { eur, eurK, slugify, timeAgo } from "@/lib/format";
import { familyLabel, isGroupFamily, familyCategory } from "@/lib/roleNames";
import { JsonLd, PercentileStrip, AnswerLead, FaqBlock } from "@/components/Seo";
import { OfficialStatsCard } from "@/components/OfficialStatsCard";
import { DevSurveyCard } from "@/components/DevSurveyCard";
import { devSurveyFor } from "@/lib/devSurvey";
import { officialForRole } from "@/lib/officialStats";
import { occupationLd, roundSpread, monthYear, currentYear, eurExact, robotsFor } from "@/lib/seo";
import { withArticle } from "@/lib/seoCopy";
import { occupationEligible, answerSentence, roleFaqs, roleNoun, rolePlural, EMEA_PLACE } from "@/lib/seoCopy";

export const revalidate = 3600;
export const dynamicParams = true;
// Nothing pre-built; each page renders on its first visit and is then served
// from the ISR cache for the hour. Without this, Next 14 rendered these routes
// on EVERY request (2-3 s per click).
export async function generateStaticParams() { return []; }

export async function generateMetadata({ params }: { params: { role: string } }): Promise<Metadata> {
  const role = await roleFromSlug(params.role);
  if (!role) return { title: "Role not found" };
  const hub = await getRoleHub(role);
  const label = familyLabel(role);
  const plural = isGroupFamily(role) ? `${label} roles` : `${label}s`;
  const sp = hub.overall.spread;
  const med = sp ? eur(sp.median) : "12 months of job ads";
  const name = role === "Other" ? "Other Roles" : label;
  const y = currentYear();
  const title = sp ? `${name} Salary in Europe ${y}: ${eurExact(sp.median)} median` : `${name} Salary in Europe ${y}: job ads from the last 12 months`;
  return {
    title,
    alternates: { canonical: `/roles/${params.role}` },
    robots: robotsFor(!!sp),
    description: sp
      ? `Median advertised base salary for ${plural} across Europe: ${eurExact(sp.median)}, from ${sp.n.toLocaleString("en-IE")} salaried job ads posted in the last 12 months (middle 50% ${eurExact(sp.p25)}–${eurExact(sp.p75)}). By level, country, city and company.`
      : `${plural} across Europe: ${hub.trackedN.toLocaleString("en-IE")} job ads tracked over the last 12 months, not yet 8 salaried ads to publish a median.`,
    openGraph: {
      title,
      images: [`/og?kicker=${encodeURIComponent(label + " · Europe")}&title=${encodeURIComponent(label + " salaries")}&value=${encodeURIComponent(hub.overall.spread ? "Median " + med : "Live from job boards")}`],
    },
  };
}


function StatCard({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="card">
      <div className="flex items-center gap-2 text-[12px] text-ink-faint"><span className="text-[var(--accent)]">{icon}</span>{label}</div>
      <div className="tnum mt-2 text-2xl font-semibold">{value}</div>
      {sub && <div className="tnum mt-1 text-[12px] text-ink-faint">{sub}</div>}
    </div>
  );
}

export default async function RolePage({ params }: { params: { role: string } }) {
  const role = await roleFromSlug(params.role);
  if (!role) notFound();
  const [hub, allRoles, refreshed, payMap, latest, byCountry, placeIdx, roleIdx] = await Promise.all([
    getRoleHub(role), getRoleFamilies(), getLastRefreshed(),
    getRolePayMap(role), getRoleLatest(role, 12), getRolePostingsByCountry(role, 5),
    getRolePlaceIndex(), getRoleIndex(),
  ]);
  const board = await getBoardDisclosure((p) => p.roleFamily === role);
  // Related roles: same category first, then the rest by sample size — only
  // families that publish, so every chip lands on a page with a number.
  const publishingRoles = new Set(roleIdx.filter((r) => r.median != null).map((r) => r.name));
  const cat = familyCategory(role);
  const adjacent = [
    ...allRoles.filter((r) => r !== role && r !== "Other" && publishingRoles.has(r) && familyCategory(r) === cat),
    ...allRoles.filter((r) => r !== role && r !== "Other" && publishingRoles.has(r) && familyCategory(r) !== cat),
  ].slice(0, 10);
  // Role × place pages that publish for this family (index is median-sorted).
  const markets = placeIdx.filter((p) => p.role === role && p.hasMedian);
  const marketCountries = markets.filter((p) => p.kind === "country");
  const marketCities = markets.filter((p) => p.kind === "city");
  const sp = hub.overall.spread;
  // Stored family key drives data + URLs; `label` is the only thing rendered.
  // Group families ("Operations") never take a plural "s" — they'd read as a
  // job title that doesn't exist.
  const label = familyLabel(role);
  const plural = isGroupFamily(role) ? `${label} roles` : `${label}s`;
  // The IC ladder always shows (its empty rungs are informative: "5/8"). The
  // management track only appears where it actually clears the n>=8 gate —
  // otherwise every role page would carry five permanently blank rows.
  const ladder = hub.byLevel.filter((b) => !isManagementLevel(b.level) || b.slice.spread != null);
  const RoleIcon = (Icon as any)[roleIconName(role)] ?? Icon.briefcase;
  const showDemand = hub.trend.dir === "up" || hub.trend.dir === "down" || hub.trend.dir === "flat";
  const rs = sp ? roundSpread(sp) : null;
  const updated = monthYear(refreshed);
  const quotable = rs && role !== "Other";
  const lead = quotable ? answerSentence({ subject: withArticle(roleNoun(role)), place: EMEA_PLACE, median: rs!.median, n: rs!.n, updated }) : null;
  const faqs = quotable ? roleFaqs({
    noun: roleNoun(role), plural: rolePlural(role), place: EMEA_PLACE,
    median: rs!.median, p25: rs!.p25, p75: rs!.p75, p90: rs!.p90, n: rs!.n,
    board,
    leader: hub.topCountries[0] ? { kind: "country", name: hub.topCountries[0].label, median: hub.topCountries[0].value } : null,
  }) : [];
  const pctCaption = rs ? `Annual advertised base salary percentiles for ${plural} across Europe, from ${rs.n} salaried job ads posted in the last 12 months tracked by SalaryRadar${updated ? ` (updated ${updated})` : ""}.` : "";

  return (
    <div className="pb-4">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Salaries", href: "/roles" }, { label: "Roles", href: "/roles" }, { label }]} /></div>

      {/* Header */}
      <header className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}><RoleIcon size={22} /></span>
            <h1 className="t-h2">{label}</h1>
          </div>
          <p className="mt-3 max-w-xl text-ink-muted">{roleBlurb(role)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full border px-3 py-1 text-[12px] text-ink-muted" style={{ background: "var(--surface-1)" }}>{familyCategory(role)}</span>
            <span className="rounded-full border px-3 py-1 text-[12px] text-ink-muted" style={{ background: "var(--surface-1)" }}>Europe</span>
            <span className="rounded-full border px-3 py-1 text-[12px] text-ink-muted" style={{ background: "var(--surface-1)" }}>Advertised base</span>
            <span className="rounded-full border px-3 py-1 text-[12px] text-ink-muted" style={{ background: "var(--surface-1)" }}>Ads from the last 12 months</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <TrendBadge trend={hub.trend} />
          <ShareButton />
          {role !== "Other" && <FollowButton target={{ kind: "role", role }} label={label} />}
        </div>
      </header>
      {lead && <AnswerLead text={lead} />}

      {!sp ? (
        <section className="mt-8"><GatedState n={hub.overall.n} what={`${label} across Europe`} tracked={hub.trackedN} /></section>
      ) : (
        <>
          {/* Stat cards */}
          <section className="stat-grid mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={<Icon.bars size={15} />} label="Median advertised base" value={eur(sp.median)} sub={`from ${hub.overall.n} salaried ads posted in the last 12 months`} />
            <StatCard icon={<Icon.scale size={15} />} label="Middle 50% of ads" value={`${eurK(sp.p25)}–${eurK(sp.p75)}`} sub="25th to 75th percentile" />
            <StatCard icon={<Icon.briefcase size={15} />} label="Job ads, last 12 months" value={hub.trackedN.toLocaleString()} sub={`${hub.disclosedN} disclose pay`} />
            <StatCard icon={<Icon.refresh size={15} />} label="Data last refreshed" value={<span className="text-xl">{timeAgo(refreshed)}</span>} sub="Re-scraped 6-hourly" />
          </section>

          {rs && <section className="mt-6"><PercentileStrip spread={rs} caption={pctCaption} /></section>}
          {rs && occupationEligible(role) && (
            <JsonLd data={occupationLd({
              name: label, path: `/roles/${slugify(role)}`, description: pctCaption, pageTitle: `${label} salary in Europe`,
              location: { kind: "emea" }, spread: rs, lastRefreshedIso: refreshed,
            })} />
          )}

          {/* EMEA pay map, scoped to this family. Clicking a country opens the
              role x country view in place (facts first, then that market's
              latest ads, then the map) instead of dropping the role by
              navigating to the generic country page. */}
          <section className="band band-map mt-10 py-10" data-pay-by-country>
            <SectionHeader kicker="Across Europe" title={`${label} pay by country`} sub="Median advertised base per market for this role family, from ads posted in the last 12 months." />
            <div className="mt-5">
              <RolePayMap
                data={payMap}
                role={role}
                label={label}
                postingsByCountry={byCountry}
                postingsHref={`/roles/${slugify(role)}/postings`}
              />
            </div>
          </section>

          {/* Latest live ads for this family — right under pay by country, because "what is
              actually open right now" is the first question a benchmark raises.
              Server-renders newest-first; the sort toggle is client-side over
              the rows already in the HTML. */}
          <section className="mt-8">
            <div className="card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="icon-chip"><Icon.briefcase size={15} /></span>
                  <span className="text-[15px] font-semibold">Latest {label} postings</span>
                </div>
                <Link href={`/roles/${slugify(role)}/postings`} className="arrow-link inline-flex items-center gap-1 text-xs">
                  <span>All {hub.liveN.toLocaleString()} live ads</span><span className="arw">→</span>
                </Link>
              </div>
              <p className="mt-1.5 text-[12px] text-ink-faint">
                Pay shown only where the ad disclosed it. Titles open the employer&rsquo;s own posting.
              </p>
              <div className="mt-3">
                <PostingList postings={latest} sortable emptyNote={`No dated ${label} ads right now.`} />
              </div>
            </div>
          </section>

          {/* Distribution curve + by-level */}
          <section className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.bars size={15} /></span><span className="text-[15px] font-semibold">Salary by seniority</span></div>
              <div className="mt-5"><LevelLadder items={ladder.map((b) => ({ level: b.level, median: b.slice.spread?.median ?? null, n: b.slice.n }))} /></div>
              <div className="mt-4 flex flex-wrap gap-2 border-t pt-4" style={{ borderColor: "var(--border)" }}>
                {ladder.map((b) => (
                  <Link key={b.level} href={`/roles/${slugify(role)}/${levelSlug(b.level)}`} className="rounded-full border px-3 py-1 text-[12px] text-ink-muted transition-colors hover:border-[var(--border-strong)] hover:text-ink" style={{ background: "var(--surface-1)" }}>
                    {b.level} <span className="tnum ml-1 text-ink-faint">{b.slice.spread ? eurK(b.slice.spread.median) : `${b.slice.n}·thin`}</span>
                  </Link>
                ))}
              </div>
            </div>
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.spark size={15} /></span><span className="text-[15px] font-semibold">Salary distribution</span></div>
              <div className="mt-4">
                {hub.dist.length >= 20
                  ? <DensityCurve values={hub.dist} spread={sp} />
                  : <MeasureBar spread={sp} />}
              </div>
              <p className="mt-2 text-[12px] text-ink-faint">{hub.dist.length >= 20 ? `Kernel-smoothed density of ${hub.overall.n} salaried postings.` : `From ${hub.overall.n} salaried postings.`}</p>
            </div>
          </section>

          {/* Three-column */}
          <section className="mt-8 grid gap-6 lg:grid-cols-3">
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.pin size={15} /></span><span className="text-[15px] font-semibold">Top paying cities</span></div>
              <div className="mt-4">{hub.topCities.length ? <RankTable rows={toPayVMs(hub.topCities, (s) => `/locations/${s}`, { flags: true })} bars={false} /> : <p className="text-sm text-ink-faint">No city clears the gate yet.</p>}</div>
            </div>
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.globe size={15} /></span><span className="text-[15px] font-semibold">Top paying countries</span></div>
              <ol className="mt-4">
                {hub.topCountries.length ? hub.topCountries.map((c, i) => (
                  <li key={c.slug} className="border-t first:border-t-0" style={{ borderColor: "var(--border)" }}>
                    <Link href={`/locations/country/${c.slug}`} className="flex h-10 items-center gap-3 transition-colors hover:bg-[var(--band)]">
                      <span className="tnum w-5 text-right text-sm text-ink-faint">{i + 1}</span>
                      <Flag country={c.label} /><span className="flex-1 truncate text-sm">{c.label}</span>
                      <span className="tnum text-sm font-semibold">{eur(c.value)}</span>
                    </Link>
                  </li>
                )) : <li className="py-4 text-sm text-ink-faint">No country clears the gate yet.</li>}
              </ol>
            </div>
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.building size={15} /></span><span className="text-[15px] font-semibold">Top companies hiring</span></div>
              <div className="mt-4">{hub.topCompanies.length ? <RankTable rows={toPayVMs(hub.topCompanies, (s) => `/companies/${s}`)} bars={false} /> : <p className="text-sm text-ink-faint">Needs 3+ postings per company.</p>}</div>
            </div>
          </section>


          {/* Job-demand insight — only when a real trend computes */}
          {showDemand && (
            <section className="mt-8">
              <div className="card flex flex-wrap items-center gap-4">
                <span className="icon-chip"><Icon.trending size={15} /></span>
                <div className="flex-1">
                  <div className="text-[15px] font-semibold">Hiring demand</div>
                  <p className="text-[13px] text-ink-muted">Recent 90-day posting activity for {label}, versus the prior 90 days.</p>
                </div>
                <TrendBadge trend={hub.trend} />
              </div>
            </section>
          )}
        </>
      )}

      {(() => { const fig = officialForRole(role); return fig ? <OfficialStatsCard fig={fig} /> : null; })()}
      {(() => { const fig = devSurveyFor(role); return fig ? <DevSurveyCard fig={fig} label={label} /> : null; })()}

      {faqs.length > 0 && <FaqBlock faqs={faqs} />}

      {/* Role × place pages — top 5 of each, then every publishing market so
          no role × place page is an orphan. */}
      {markets.length > 0 && (
        <section className="mt-8">
          <SectionHeader kicker="By market" title={`${label} salary by country and city`} />
          <div className="mt-5 grid gap-6 lg:grid-cols-2">
            {([["Top countries", marketCountries], ["Top cities", marketCities]] as const).map(([h, list]) => list.length > 0 && (
              <div key={h} className="card">
                <div className="text-[15px] font-semibold">{h} for {label}</div>
                <ol className="mt-3">
                  {list.slice(0, 5).map((m) => (
                    <li key={m.placeSlug} className="border-t first:border-t-0" style={{ borderColor: "var(--border)" }}>
                      <Link href={`/roles/${m.slug}/${m.kind}/${m.placeSlug}`} className="flex h-10 items-center gap-3 transition-colors hover:bg-[var(--band)]">
                        <span className="min-w-0 flex-1 truncate text-sm">{label} in {m.place}</span>
                        <span className="tnum text-[12px] text-ink-faint">n={m.n}</span>
                        <span className="tnum text-sm font-semibold">{eur(m.median!)}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          {markets.length > 10 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="text-[12px] text-ink-faint">All markets:</span>
              {markets.map((m) => (
                <Link key={m.kind + m.placeSlug} href={`/roles/${m.slug}/${m.kind}/${m.placeSlug}`} className="rounded-full border px-2.5 py-1 text-[12px] text-ink-muted hover:text-ink" style={{ background: "var(--surface-1)" }}>{m.place}</Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Related roles */}
      <section className="mt-8">
        <SectionHeader kicker="Related" title="Related roles" />
        <div className="mt-4 flex flex-wrap gap-2">
          {adjacent.map((r) => (
            <Link key={r} href={`/roles/${slugify(r)}`} className="rounded-full border px-3 py-1.5 text-[13px] text-ink-muted transition-colors hover:border-[var(--border-strong)] hover:text-ink" style={{ background: "var(--surface-1)" }}>{familyLabel(r)}</Link>
          ))}
        </div>
      </section>

      {/* CTA + methodology */}
      <section className="section-y grid gap-5 md:grid-cols-2">
        <div className="band-dark flex flex-col p-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><Icon.users size={20} className="text-white" /></span>
          <h3 className="mt-4 text-xl font-bold text-white">Add your salary</h3>
          <p className="mt-2 text-[14px] leading-relaxed" style={{ color: "rgba(255,255,255,.72)" }}>Anonymously sharpen the benchmark for {plural} across Europe.</p>
          <div className="mt-auto pt-6"><Link href="/add" className="pill-btn pill-btn-light"><span>Add your salary</span><span className="arw">→</span></Link></div>
        </div>
        <div className="card flex flex-col">
          <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.doc size={15} /></span><span className="text-[15px] font-semibold">How we calculate</span></div>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-muted">Every figure is the median of advertised base salaries from job ads posted in the last 12 months, gated at 8 postings, currency-normalised, city-anchored. No guessed bonus or equity.</p>
          <div className="mt-auto pt-6"><PillButton href="/methodology">Read the methodology</PillButton></div>
        </div>
      </section>
    </div>
  );
}
