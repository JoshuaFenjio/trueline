import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getRoleLevelHub, roleFromSlug, getRoleFamilies, getRoleLevelIndex, getLastRefreshed, getBoardDisclosure } from "@/lib/data";
import { JsonLd, PercentileStrip, AnswerLead, FaqBlock } from "@/components/Seo";
import { occupationLd, roundSpread, monthYear, currentYear, eurExact, robotsFor } from "@/lib/seo";
import { occupationEligible, answerSentence, roleFaqs, levelNoun, withArticle, EMEA_PLACE } from "@/lib/seoCopy";
import { LEVELS, levelSlug, levelFromSlug, isManagementLevel, levelHeading, levelPhrase, levelRolesPhrase, levelTitleStem } from "@/lib/levels";
import { RankTable, toPayVMs, Breadcrumbs, PillButton, GatedState } from "@/components/blocks";
import { MeasureBar } from "@/components/MeasureBar";
import { DensityCurve } from "@/components/DensityCurve";
import { Flag } from "@/components/Flag";
import { Icon } from "@/components/icons";
import { roleIconName } from "@/lib/roleBlurbs";
import { eur, eurK, slugify } from "@/lib/format";
import { familyLabel, isGroupFamily } from "@/lib/roleNames";

export const revalidate = 3600;
export const dynamicParams = true;

// Pre-render every family × level. Thin combinations still build — they render
// the honest empty state, not an invented number.
export async function generateStaticParams() {
  // Every family x IC level (thin ones still build — they render the honest
  // empty state), plus management levels ONLY where they clear the median gate.
  // Pre-rendering 5 blank management pages per family would quintuple the build
  // for pages that say nothing; dynamicParams keeps the rest reachable.
  const [roles, index] = await Promise.all([getRoleFamilies(), getRoleLevelIndex()]);
  const gated = new Set(index.filter((r) => r.hasMedian).map((r) => `${r.slug}/${r.levelSlug}`));
  const out: { role: string; level: string }[] = [];
  for (const r of roles) {
    for (const l of LEVELS) {
      const key = `${slugify(r)}/${levelSlug(l)}`;
      if (!isManagementLevel(l) || gated.has(key)) out.push({ role: slugify(r), level: levelSlug(l) });
    }
  }
  return out;
}

export async function generateMetadata({ params }: { params: { role: string; level: string } }): Promise<Metadata> {
  const role = await roleFromSlug(params.role);
  const level = levelFromSlug(params.level);
  if (!role || !level) return { title: "Role not found" };
  const hub = await getRoleLevelHub(role, level);
  const label = familyLabel(role);
  const plural = isGroupFamily(role) ? `${label} roles` : `${label}s`;
  const sp = hub.overall.spread;
  const med = sp ? eur(sp.median) : "12 months of job ads";
  const stem = levelTitleStem(level, label).replace(/ salary/, " Salary");
  const y = currentYear();
  const title = sp ? `${stem} in Europe ${y}: ${eurExact(sp.median)} median` : `${stem} in Europe ${y}: job ads from the last 12 months`;
  return {
    title,
    alternates: { canonical: `/roles/${params.role}/${params.level}` },
    robots: robotsFor(!!sp),
    description: sp
      ? `Median advertised base salary for ${levelPhrase(level, plural)} across Europe: ${eurExact(sp.median)}, from ${sp.n.toLocaleString("en-IE")} salaried job ads posted in the last 12 months (middle 50% ${eurExact(sp.p25)}–${eurExact(sp.p75)}). By country and company.`
      : `${levelPhrase(level, plural)} across Europe: ${hub.trackedN.toLocaleString("en-IE")} job ads tracked over the last 12 months, not yet 8 salaried ads with a stated level to publish a median.`,
    openGraph: {
      title,
      images: [`/og?kicker=${encodeURIComponent(level + " · " + label)}&title=${encodeURIComponent(levelHeading(level, label))}&value=${encodeURIComponent(hub.overall.spread ? "Median " + med : "Live from job boards")}`],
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

// The level switcher — every band, current one highlighted, gated ones dimmed
// but still linked (they lead to their own honest empty state).
function LevelSwitch({ role, current, siblings }: {
  role: string; current: string;
  siblings: { level: string; median: number | null; n: number; gated: boolean }[];
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {siblings.map((s) => {
        const active = s.level === current;
        return (
          <Link
            key={s.level}
            href={`/roles/${slugify(role)}/${levelSlug(s.level as any)}`}
            className={`rounded-full border px-3.5 py-1.5 text-[13px] transition-colors ${active ? "border-[var(--accent)] text-ink" : "text-ink-muted hover:border-[var(--border-strong)] hover:text-ink"}`}
            style={{ background: active ? "var(--accent-soft)" : "var(--surface-1)" }}
          >
            {s.level}
            <span className="tnum ml-2 text-ink-faint">{s.median != null ? eurK(s.median) : `${s.n}·thin`}</span>
          </Link>
        );
      })}
    </div>
  );
}

export default async function RoleLevelPage({ params }: { params: { role: string; level: string } }) {
  const role = await roleFromSlug(params.role);
  const level = levelFromSlug(params.level);
  if (!role || !level) notFound();

  const [hub, refreshed, board] = await Promise.all([
    getRoleLevelHub(role, level), getLastRefreshed(),
    getBoardDisclosure((p) => p.roleFamily === role && p.level === level && p.levelExplicit),
  ]);
  const sp = hub.overall.spread;
  const rs = sp ? roundSpread(sp) : null;
  const updated = monthYear(refreshed);
  const RoleIcon = (Icon as any)[roleIconName(role)] ?? Icon.briefcase;
  // Sibling bands that DO clear the gate — surfaced in the empty state so a thin
  // page still points somewhere useful.
  const liveSiblings = hub.siblings.filter((s) => s.level !== level && s.median != null);
  const label = familyLabel(role);
  const plural = isGroupFamily(role) ? `${label} roles` : `${label}s`;
  const heading = levelHeading(level, label);
  const quotable = rs && role !== "Other";
  const lnoun = levelNoun(level, role, isManagementLevel(level));
  const lead = quotable ? answerSentence({ subject: withArticle(lnoun), place: EMEA_PLACE, median: rs!.median, n: rs!.n, updated }) : null;
  const faqs = quotable ? roleFaqs({
    noun: lnoun, plural: levelPhrase(level, plural), place: EMEA_PLACE,
    median: rs!.median, p25: rs!.p25, p75: rs!.p75, p90: rs!.p90, n: rs!.n,
    board,
    leader: hub.topCountries[0] ? { kind: "country", name: hub.topCountries[0].label, median: hub.topCountries[0].value } : null,
  }) : [];
  const pctCaption = rs ? `Annual advertised base salary percentiles for ${levelPhrase(level, plural)} across Europe, from ${rs.n} salaried job ads posted in the last 12 months tracked by SalaryRadar${updated ? ` (updated ${updated})` : ""}.` : "";

  return (
    <div className="pb-4">
      <div className="pt-8">
        <Breadcrumbs items={[{ label: "Salaries", href: "/roles" }, { label, href: `/roles/${slugify(role)}` }, { label: level }]} />
      </div>

      {/* Header */}
      <header className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}><RoleIcon size={22} /></span>
            <h1 className="t-h2">{levelHeading(level, label)}</h1>
          </div>
          <p className="mt-3 max-w-xl text-ink-muted">
            Advertised base pay for {levelRolesPhrase(level, label)} across Europe, from ads posted in the last 12 months on company job boards.
          </p>
        </div>
      </header>
      {lead && <AnswerLead text={lead} />}

      {/* Level switcher */}
      <section className="mt-6">
        <LevelSwitch role={role} current={level} siblings={hub.siblings.filter((s) => !isManagementLevel(s.level) || s.median != null || s.level === level)} />
      </section>

      {!sp ? (
        /* Honest empty state — no invented number under the gate. */
        <section className="mt-8 space-y-4">
          <GatedState n={hub.overall.n} what={`${levelHeading(level, label)} across Europe`} tracked={hub.trackedN} />
          {liveSiblings.length > 0 && (
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.bars size={15} /></span><span className="text-[15px] font-semibold">Levels we can show for {label}</span></div>
              <ol className="mt-4">
                {liveSiblings.map((s) => (
                  <li key={s.level} className="border-t first:border-t-0" style={{ borderColor: "var(--border)" }}>
                    <Link href={`/roles/${slugify(role)}/${levelSlug(s.level)}`} className="flex h-10 items-center gap-3 transition-colors hover:bg-[var(--band)]">
                      <span className="flex-1 text-sm">{levelHeading(s.level as any, label)}</span>
                      <span className="tnum text-sm text-ink-faint">{s.n} salaried</span>
                      <span className="tnum text-sm font-semibold">{eur(s.median!)}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div className="text-center">
            <PillButton href={`/roles/${slugify(role)}`}>See all {label} levels</PillButton>
          </div>
        </section>
      ) : (
        <>
          {/* Stat cards */}
          <section className="stat-grid mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={<Icon.bars size={15} />} label="Median advertised base" value={eur(sp.median)} sub={`from ${hub.overall.n} salaried ads posted in the last 12 months`} />
            <StatCard icon={<Icon.scale size={15} />} label="Middle 50% of ads" value={`${eurK(sp.p25)}–${eurK(sp.p75)}`} sub="25th to 75th percentile" />
            <StatCard icon={<Icon.spark size={15} />} label="Top 10% of ads (P90)" value={eurK(sp.p90)} sub="Best-paid tenth" />
            <StatCard icon={<Icon.briefcase size={15} />} label="Job ads, last 12 months" value={hub.trackedN.toLocaleString()} sub={`${hub.disclosedN} disclose pay`} />
          </section>

          {rs && <section className="mt-6"><PercentileStrip spread={rs} caption={pctCaption} /></section>}
          {rs && occupationEligible(role) && (
            <JsonLd data={occupationLd({
              name: heading, path: `/roles/${slugify(role)}/${levelSlug(level)}`, description: pctCaption, pageTitle: `${heading} salary in Europe`,
              location: { kind: "emea" }, spread: rs, lastRefreshedIso: refreshed,
            })} />
          )}

          {/* Distribution */}
          <section className="mt-8">
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.spark size={15} /></span><span className="text-[15px] font-semibold">Salary distribution — {levelHeading(level, label)}</span></div>
              <div className="mt-4">
                {hub.dist.length >= 20 ? <DensityCurve values={hub.dist} spread={sp} /> : <MeasureBar spread={sp} />}
              </div>
              <p className="mt-2 text-[12px] text-ink-faint">{hub.dist.length >= 20 ? `Kernel-smoothed density of ${hub.overall.n} salaried job ads.` : `From ${hub.overall.n} salaried job ads.`}</p>
            </div>
          </section>

          {/* Countries + companies */}
          <section className="band band-stone mt-10 grid grid-cols-1 gap-6 py-10 lg:grid-cols-2">
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.globe size={15} /></span><span className="text-[15px] font-semibold">Top paying countries</span></div>
              <ol className="mt-4">
                {hub.topCountries.length ? hub.topCountries.map((c, i) => (
                  <li key={c.slug} className="border-t first:border-t-0" style={{ borderColor: "var(--border)" }}>
                    <Link href={`/locations/country/${c.slug}`} className="flex h-10 items-center gap-3 transition-colors hover:bg-[var(--band)]">
                      <span className="tnum w-5 text-right text-sm text-ink-faint">{i + 1}</span>
                      <Flag country={c.label} /><span className="min-w-0 flex-1 truncate text-sm">{c.label}</span>
                      <span className="tnum text-sm font-semibold">{eur(c.value)}</span>
                    </Link>
                  </li>
                )) : <li className="py-4 text-sm text-ink-faint">No country clears the gate at this level yet.</li>}
              </ol>
            </div>
            <div className="card">
              <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.building size={15} /></span><span className="text-[15px] font-semibold">Top companies hiring</span></div>
              <div className="mt-4">{hub.topCompanies.length ? <RankTable rows={toPayVMs(hub.topCompanies, (s) => `/companies/${s}`)} /> : <p className="text-sm text-ink-faint">Needs 3+ postings per company at this level.</p>}</div>
            </div>
          </section>
        </>
      )}

      {faqs.length > 0 && <FaqBlock faqs={faqs} />}

      {/* CTA + parent role */}
      <section className="section-y grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="band-dark flex flex-col p-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><Icon.users size={20} className="text-white" /></span>
          <h3 className="mt-4 text-xl font-bold text-white">Add your salary</h3>
          <p className="mt-2 text-[14px] leading-relaxed" style={{ color: "rgba(255,255,255,.72)" }}>Anonymously sharpen the benchmark for {levelPhrase(level, plural)} across Europe.</p>
          <div className="mt-auto pt-6"><Link href="/add" className="pill-btn pill-btn-light"><span>Add your salary</span><span className="arw">→</span></Link></div>
        </div>
        <div className="card flex flex-col">
          <div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.target size={15} /></span><span className="text-[15px] font-semibold">All {label} levels</span></div>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-muted">Compare {label} pay across every seniority band, plus cities, countries and companies.</p>
          <div className="mt-auto pt-6"><PillButton href={`/roles/${slugify(role)}`}>Open the {label} hub</PillButton></div>
        </div>
      </section>
    </div>
  );
}
