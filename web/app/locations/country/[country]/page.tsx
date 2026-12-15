import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCountryDetail, getEuropePayData, countryFromSlug, getLastRefreshed, getBoardDisclosure } from "@/lib/data";
import { AnswerLead, FaqBlock } from "@/components/Seo";
import { monthYear, currentYear, eurExact, robotsFor } from "@/lib/seo";
import { answerSentence, placeFaqs, inPlace } from "@/lib/seoCopy";
import { SectionHeader, RankTable, toPayVMs, LevelLadder, Breadcrumbs, PillButton, GatedState } from "@/components/blocks";
import { EuropePayMap } from "@/components/EuropePayMap";
import { Donut } from "@/components/Donut";
import { Flag } from "@/components/Flag";
import { PlaceHero } from "@/components/PlaceHero";
import { Icon } from "@/components/icons";
import { familyLabel } from "@/lib/roleNames";
import { isManagementLevel } from "@/lib/levels";
import { eur, slugify } from "@/lib/format";

export const revalidate = 3600;
export const dynamicParams = true;
// Nothing pre-built; each page renders on its first visit and is then served
// from the ISR cache for the hour. Without this, Next 14 rendered these routes
// on EVERY request (2-3 s per click).
export async function generateStaticParams() { return []; }

export async function generateMetadata({ params }: { params: { country: string } }): Promise<Metadata> {
  const country = await countryFromSlug(params.country);
  if (!country) return { title: "Country not found" };
  const d = await getCountryDetail(country);
  const med = d.median ? eur(d.median) : "12 months of job ads";
  const y = currentYear();
  const at = inPlace(country);
  const title = d.median != null ? `Salaries in ${at} ${y}: ${eurExact(d.median)} median` : `Salaries in ${at} ${y}: job ads from the last 12 months`;
  return {
    title,
    alternates: { canonical: `/locations/country/${params.country}` },
    robots: robotsFor(d.median != null),
    description: d.median != null
      ? `Median advertised base salary in ${at} across all tracked roles: ${eurExact(d.median)}, from ${d.n.toLocaleString("en-IE")} salaried job ads posted in the last 12 months. Pay by role family, city and top-paying employers.`
      : `${country}: ${d.trackedN.toLocaleString("en-IE")} job ads tracked over the last 12 months, not yet 8 salaried ads to publish a median.`,
    openGraph: { title, images: [`/og?kicker=${encodeURIComponent(country + " · Europe")}&title=${encodeURIComponent("Salaries in " + country)}&value=${encodeURIComponent(d.median ? "Median " + med : "Live from job boards")}`] },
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

export default async function CountryPage({ params }: { params: { country: string } }) {
  const country = await countryFromSlug(params.country);
  if (!country) notFound();
  const [d, europe, refreshed, board] = await Promise.all([getCountryDetail(country), getEuropePayData(), getLastRefreshed(), getBoardDisclosure((p) => p.country === country)]);
  const updated = monthYear(refreshed);
  const lead = d.median != null ? answerSentence({ subject: "all tracked roles", place: country, median: d.median, n: d.n, updated }) : null;
  const faqs = d.median != null ? placeFaqs({
    place: country, median: d.median, n: d.n, board,
    topRole: d.topRoles[0] ? { label: familyLabel(d.topRoles[0].role), median: d.topRoles[0].median } : null,
    topCompany: d.companies[0] ? { name: d.companies[0].label, median: d.companies[0].value } : null,
  }) : [];

  const nonOther = d.roleDist.filter((r) => r.role !== "Other");
  const top = nonOther.slice(0, 6);
  const restN = d.trackedN - top.reduce((s, r) => s + r.n, 0);
  const segments = [...top.map((r) => ({ label: familyLabel(r.role), value: r.n })), ...(restN > 0 ? [{ label: "Other / unclassified", value: restN }] : [])];
  const otherPct = d.trackedN ? Math.round((restN / d.trackedN) * 100) : 0;
  const maxCompare = Math.max(1, ...d.compare.map((c) => c.median));

  return (
    <div className="pb-4">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Salaries", href: "/locations" }, { label: "Countries", href: "/locations/countries" }, { label: country }]} /></div>

      {/* Header — same full-bleed place-hero treatment as city pages */}
      <PlaceHero title={country} photoName={country} flagCountry={country}>
        <span><span className="tnum">{d.rolesBenchmarked}</span> benchmarked role families · <span className="tnum">{d.companyCount}</span> companies</span>
      </PlaceHero>
      {lead && <AnswerLead text={lead} />}
      <div className="mt-6 flex flex-wrap gap-3">
        <PillButton href="#cities">Explore salaries</PillButton>
        <Link href="/locations/countries" className="pill-btn"><Icon.scale size={15} /><span>Compare countries</span></Link>
      </div>
      <div className="band band-map mt-8 py-8">
        <div className="card !p-3">
          <EuropePayMap data={europe} highlightCountry={country} />
        </div>
      </div>

      {d.median == null ? (
        <section className="mt-8"><GatedState n={d.n} what={country} tracked={d.trackedN} /></section>
      ) : (
        <>
          {/* Stat row */}
          <section className="stat-grid mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={<Icon.bars size={15} />} label="Median advertised base" value={eur(d.median)} sub={`from ${d.n} salaried ads posted in the last 12 months`} />
            <StatCard icon={<Icon.briefcase size={15} />} label="Job ads, last 12 months" value={d.trackedN.toLocaleString()} sub={`${d.rolesBenchmarked} role families benchmarked`} />
            <StatCard icon={<Icon.shield size={15} />} label="Job ads that disclose pay" value={d.disclosurePct == null ? "—" : `${d.disclosurePct}%`} sub={d.disclosurePct == null ? "no employer-board ads here" : `of ${d.disclosureBase.toLocaleString()} ads on employers' own job boards`} />
            <StatCard icon={<Icon.globe size={15} />} label="Rank by median pay in Europe" value={d.medianRank ? `#${d.medianRank}` : "—"} sub={d.medianRank ? `of ${d.total} countries with a median` : undefined} />
          </section>

          {/* Three-column */}
          <section className="mt-8 grid gap-6 lg:grid-cols-3" id="cities">
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.pin size={15} /></span><span className="text-[15px] font-semibold">Top paying cities</span></div>
              <ol className="mt-4">
                {d.cities.length ? d.cities.map((c, i) => (
                  <li key={c.slug} className="border-t first:border-t-0" style={{ borderColor: "var(--border)" }}>
                    <Link href={`/locations/${c.slug}`} className="flex h-10 items-center gap-3 transition-colors hover:bg-[var(--band)]">
                      <span className="tnum w-5 text-right text-sm text-ink-faint">{i + 1}</span>
                      <Flag country={country} /><span className="min-w-0 flex-1 truncate text-sm">{c.city} <span className="tnum text-[11px] text-ink-faint">{c.n} ads</span></span>
                      <span className="tnum text-sm font-semibold">{eur(c.median)}</span>
                    </Link>
                  </li>
                )) : <li className="py-4 text-sm text-ink-faint">No city clears the gate yet.</li>}
              </ol>
            </div>
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.building size={15} /></span><span className="text-[15px] font-semibold">Top paying companies</span></div>
              <div className="mt-4">{d.companies.length ? <RankTable rows={toPayVMs(d.companies, (s) => `/companies/${s}`)} /> : <p className="text-sm text-ink-faint">Needs 3+ postings per company.</p>}</div>
            </div>
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.layers size={15} /></span><span className="text-[15px] font-semibold">Role distribution</span></div>
              <div className="mt-4">
                {otherPct > 40 ? (
                  <ul className="space-y-2 text-sm">
                    {segments.map((s) => (
                      <li key={s.label} className="flex items-center gap-2">
                        <span className="flex-1 truncate text-ink-muted">{s.label}</span>
                        <span className="tnum text-ink">{Math.round((s.value / d.trackedN) * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                ) : <Donut segments={segments} centerLabel={d.trackedN.toLocaleString()} centerSub="job ads posted in the last 12 months" />}
              </div>
            </div>
          </section>

          {/* Top-paying role families -> role × country pages */}
          {d.topRoles.length > 0 && (
            <section className="mt-8">
              <div className="card">
                <div className="text-[15px] font-semibold">Top-paying role families in {country}</div>
                <ol className="mt-4">
                  {d.topRoles.map((r, i) => (
                    <li key={r.slug} className="border-t first:border-t-0" style={{ borderColor: "var(--border)" }}>
                      <Link href={`/roles/${r.slug}/country/${d.slug}`} className="flex h-10 items-center gap-3 transition-colors hover:bg-[var(--band)]">
                        <span className="tnum w-5 text-right text-sm text-ink-faint">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-sm">{familyLabel(r.role)} <span className="tnum text-[11px] text-ink-faint">n={r.n}</span></span>
                        <span className="tnum text-sm font-semibold">{eur(r.median)}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          )}

          {/* How country compares */}
          {d.compare.length > 1 && (
            <section className="mt-8">
              <div className="card">
                <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.bars size={15} /></span><span className="text-[15px] font-semibold">How {country} compares</span></div>
                <p className="mt-1 text-[13px] text-ink-faint">Median base salary versus the nearest markets.</p>
                <div className="mt-4 space-y-2.5">
                  {d.compare.map((c) => (
                    <div key={c.country} className="flex items-center gap-3">
                      <span className="flex w-36 items-center gap-2 truncate text-sm"><Flag country={c.country} /><span className={c.isSelf ? "font-semibold" : ""}>{c.country}</span></span>
                      <span className="rank-track block flex-1"><span className="rank-fill" style={{ width: `${(c.median / maxCompare) * 100}%`, background: c.isSelf ? "var(--accent)" : "var(--border-strong)" }} /></span>
                      <span className="tnum w-20 text-right text-sm font-semibold">{eur(c.median)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Comp by experience */}
          <section className="mt-8">
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.trending size={15} /></span><span className="text-[15px] font-semibold">Compensation by experience</span></div>
              <div className="mt-5 max-w-2xl"><LevelLadder items={d.byLevel.filter((b) => !isManagementLevel(b.level) || b.median != null).map((b) => ({ level: b.level, median: b.median, n: b.n }))} /></div>
            </div>
          </section>

          {/* Insights */}
          {d.insights.length > 0 && (
            <section className="mt-8">
              <SectionHeader kicker="Insights" title={`What the ${country} data shows`} />
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {d.insights.map((ins, i) => {
                  const I = (Icon as any)[ins.icon] ?? Icon.target;
                  return <div key={i} className="card"><span className="icon-chip"><I size={16} /></span><p className="mt-3 text-[14px] leading-relaxed text-ink-muted">{ins.text}</p></div>;
                })}
              </div>
            </section>
          )}
        </>
      )}

      {faqs.length > 0 && <FaqBlock faqs={faqs} />}

      {/* CTA band */}
      <section className="section-y grid gap-5 md:grid-cols-2">
        <div className="card flex flex-col gap-3">
          <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.scale size={15} /></span><span className="text-[15px] font-semibold">Compare countries</span></div>
          <p className="text-[14px] text-ink-muted">See how {country} ranks against every European market by median base and transparency.</p>
          <div className="mt-1"><PillButton href="/locations/countries">All countries</PillButton></div>
        </div>
        <div className="card flex flex-col gap-3">
          <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.users size={15} /></span><span className="text-[15px] font-semibold">Add your salary</span></div>
          <p className="text-[14px] text-ink-muted">Sharpen the benchmark for {country} — anonymously, in a minute.</p>
          <div className="mt-1"><PillButton href="/add">Add your salary</PillButton></div>
        </div>
      </section>
    </div>
  );
}
