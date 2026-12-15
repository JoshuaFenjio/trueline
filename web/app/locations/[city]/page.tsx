import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCityDetail, cityFromSlug, getLastRefreshed, getBoardDisclosure } from "@/lib/data";
import { AnswerLead, FaqBlock } from "@/components/Seo";
import { monthYear, currentYear, eurExact, robotsFor } from "@/lib/seo";
import { answerSentence, placeFaqs } from "@/lib/seoCopy";
import { SectionHeader, RankTable, toPayVMs, Breadcrumbs, PillButton, GatedState } from "@/components/blocks";
import { PlaceHero } from "@/components/PlaceHero";
import { Sparkline } from "@/components/Sparkline";
import { Flag } from "@/components/Flag";
import { PlaceTile } from "@/components/PlaceTile";
import { Icon } from "@/components/icons";
import { familyLabel } from "@/lib/roleNames";
import { eur, eurK, slugify } from "@/lib/format";

export const revalidate = 3600;
export const dynamicParams = true;
// Nothing pre-built; each page renders on its first visit and is then served
// from the ISR cache for the hour. Without this, Next 14 rendered these routes
// on EVERY request (2-3 s per click).
export async function generateStaticParams() { return []; }

export async function generateMetadata({ params }: { params: { city: string } }): Promise<Metadata> {
  const city = await cityFromSlug(params.city);
  if (!city) return { title: "City not found" };
  const d = await getCityDetail(city);
  const med = d.median ? eur(d.median) : "12 months of job ads";
  const y = currentYear();
  const title = d.median != null ? `Salaries in ${city} ${y}: ${eurExact(d.median)} median` : `Salaries in ${city} ${y}: job ads from the last 12 months`;
  return {
    title,
    alternates: { canonical: `/locations/${params.city}` },
    robots: robotsFor(d.median != null),
    description: d.median != null
      ? `Median advertised base salary in ${city} across all tracked roles: ${eurExact(d.median)}, from ${d.n.toLocaleString("en-IE")} salaried job ads posted in the last 12 months. Pay by role family, top-paying employers${d.country ? ` and how ${city} compares with ${d.country}` : ""}.`
      : `${city}: ${d.trackedN.toLocaleString("en-IE")} job ads tracked over the last 12 months, not yet 8 salaried ads to publish a median.`,
    openGraph: { title, images: [`/og?kicker=${encodeURIComponent(city + " · Europe")}&title=${encodeURIComponent("Salaries in " + city)}&value=${encodeURIComponent(d.median ? "Median " + med : "Live from job boards")}`] },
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

export default async function CityPage({ params }: { params: { city: string } }) {
  const city = await cityFromSlug(params.city);
  if (!city) notFound();
  const [d, refreshed, board] = await Promise.all([getCityDetail(city), getLastRefreshed(), getBoardDisclosure((p) => p.city === city)]);
  const updated = monthYear(refreshed);
  const topRole = d.topRoles.find((r) => r.role !== "Other");
  const lead = d.median != null ? answerSentence({ subject: "all tracked roles", place: city, median: d.median, n: d.n, updated }) : null;
  const faqs = d.median != null ? placeFaqs({
    place: city, median: d.median, n: d.n, board,
    topRole: topRole ? { label: familyLabel(topRole.role), median: topRole.median } : null,
    topCompany: d.topCompanies[0] ? { name: d.topCompanies[0].label, median: d.topCompanies[0].value } : null,
  }) : [];
  const vsCountry = d.median != null && d.countryMedian ? Math.round(((d.median - d.countryMedian) / d.countryMedian) * 100) : null;
  const maxRole = Math.max(1, ...d.topRoles.map((r) => r.median));

  return (
    <div className="pb-4">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Salaries", href: "/locations" }, { label: "Cities", href: "/locations" }, { label: city }]} /></div>

      {/* Header — full-bleed place hero (teal-duotone photo where we have one,
          tinted silhouette otherwise). See PlaceHero. */}
      <PlaceHero title={city} photoName={city} flagCountry={d.country}>
        {d.country && <Link href={`/locations/country/${slugify(d.country)}`} className="underline-offset-2 hover:underline">{d.country}</Link>}
        <span className="eyebrow-pill"><span className="eyebrow">{d.trackedN.toLocaleString()} job ads tracked over the last 12 months</span></span>
      </PlaceHero>

      {d.median == null ? (
        <section className="mt-8"><GatedState n={d.n} what={city} tracked={d.trackedN} /></section>
      ) : (
        <>
          {lead && <AnswerLead text={lead} />}
          {/* Stat cards */}
          <section className="stat-grid mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={<Icon.bars size={15} />} label="Median advertised base" value={eur(d.median)} sub={`from ${d.n} salaried ads posted in the last 12 months`} />
            <StatCard icon={<Icon.briefcase size={15} />} label="Job ads, last 12 months" value={d.trackedN.toLocaleString()} sub={`${d.rolesBenchmarked} role families benchmarked`} />
            <StatCard icon={<Icon.target size={15} />} label="Salaried job ads" value={d.n.toLocaleString()} sub="the sample behind the median" />
            <StatCard icon={<Icon.shield size={15} />} label="Job ads that disclose pay" value={d.disclosurePct == null ? "—" : `${d.disclosurePct}%`} sub={d.disclosurePct == null ? "no employer-board ads here" : `of ${d.disclosureBase.toLocaleString()} ads on employers' own job boards`} />
          </section>

          {/* How city compares */}
          {(vsCountry != null || d.rankInCountry) && d.country && (
            <section className="mt-8">
              <div className="card flex flex-wrap items-center gap-6">
                <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.scale size={15} /></span><span className="text-[15px] font-semibold">How {city} compares</span></div>
                {vsCountry != null && <div><div className="tnum text-xl font-semibold" style={{ color: vsCountry >= 0 ? "var(--mint)" : "var(--ember)" }}>{vsCountry >= 0 ? "+" : ""}{vsCountry}%</div><div className="text-[12px] text-ink-faint">vs {d.country} median ({eur(d.countryMedian!)})</div></div>}
                {d.rankInCountry && <div><div className="tnum text-xl font-semibold">#{d.rankInCountry.pos}</div><div className="text-[12px] text-ink-faint">of {d.rankInCountry.total} {d.country} cities by median</div></div>}
              </div>
            </section>
          )}

          {/* Top roles + pay trend */}
          <section className="band band-sea mt-10 grid gap-6 py-10 lg:grid-cols-2">
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.briefcase size={15} /></span><span className="text-[15px] font-semibold">Top-paying role families in {city}</span></div>
              <ol className="mt-4">
                {d.topRoles.length ? d.topRoles.map((r, i) => (
                  <li key={r.slug} className="border-t first:border-t-0" style={{ borderColor: "var(--border)" }}>
                    <Link href={r.role === "Other" ? `/roles/${r.slug}` : `/roles/${r.slug}/city/${d.slug}`} className="flex h-11 items-center gap-3 transition-colors hover:bg-[var(--band)]">
                      <span className="tnum w-5 text-right text-sm text-ink-faint">{i + 1}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm">{familyLabel(r.role)} <span className="tnum text-[11px] text-ink-faint">n={r.n}</span></span><span className="rank-track mt-1 block"><span className="rank-fill" style={{ width: `${(r.median / maxRole) * 100}%`, background: "var(--accent)" }} /></span></span>
                      <span className="tnum text-sm font-semibold">{eur(r.median)}</span>
                    </Link>
                  </li>
                )) : <li className="py-4 text-sm text-ink-faint">No role family clears the 8-ad gate here yet.</li>}
              </ol>
            </div>
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.trending size={15} /></span><span className="text-[15px] font-semibold">Pay trend in {city}</span></div>
              {d.history.length >= 2 ? (
                <div className="mt-4">
                  <Sparkline values={d.history.map((h) => h.median)} width={480} height={120} className="w-full" />
                  <div className="tnum mt-2 flex justify-between text-[11px] text-ink-faint"><span>{d.history[0].month} · {eurK(d.history[0].median)}</span><span>{d.history[d.history.length - 1].month} · {eurK(d.history[d.history.length - 1].median)}</span></div>
                </div>
              ) : <p className="mt-4 text-sm text-ink-faint">Not enough monthly history yet to plot a trend. We show one once two months each clear the sample gate.</p>}
            </div>
          </section>

          {/* Top companies */}
          <section className="mt-8">
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.building size={15} /></span><span className="text-[15px] font-semibold">Top paying companies in {city}</span></div>
              <div className="mt-4">{d.topCompanies.length ? <RankTable rows={toPayVMs(d.topCompanies, (s) => `/companies/${s}`)} /> : <p className="text-sm text-ink-faint">Needs 3+ postings per company.</p>}</div>
            </div>
          </section>

          {/* Related markets */}
          {d.related.length > 0 && (
            <section className="mt-8">
              <SectionHeader kicker="Related" title={`Other ${d.country ?? "nearby"} cities`} />
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {d.related.map((r) => (
                  <PlaceTile key={r.slug} name={r.city} href={`/locations/${r.slug}`} median={r.median} n={r.n} flagCountry={r.country} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {faqs.length > 0 && <FaqBlock faqs={faqs} />}

      {/* Dual CTA */}
      <section className="section-y grid gap-5 md:grid-cols-2">
        <div className="card flex flex-col gap-3">
          <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.scale size={15} /></span><span className="text-[15px] font-semibold">Compare cities</span></div>
          <p className="text-[14px] text-ink-muted">See how {city} ranks against other European markets by median base.</p>
          <div className="mt-1"><PillButton href="/locations">All cities</PillButton></div>
        </div>
        <div className="card flex flex-col gap-3">
          <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.users size={15} /></span><span className="text-[15px] font-semibold">Add your salary</span></div>
          <p className="text-[14px] text-ink-muted">Sharpen the benchmark for {city} — anonymously, in a minute.</p>
          <div className="mt-1"><PillButton href="/add">Add your salary</PillButton></div>
        </div>
      </section>
    </div>
  );
}
