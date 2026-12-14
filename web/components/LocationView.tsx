import Link from "next/link";
import { LocationHub } from "@/lib/data";
import { SectionHeader, RankTable, toPayVMs, TrendBadge, GatedState, Breadcrumbs } from "@/components/blocks";
import { MeasureBar } from "@/components/MeasureBar";
import { Card } from "@/components/ui";
import { eur } from "@/lib/format";
import { familyLabel } from "@/lib/roleNames";

export function LocationView({ hub, related = [] }: { hub: LocationHub; related?: { label: string; href: string }[] }) {
  const kindLabel = hub.kind === "city" ? "City" : "Country";
  const indexHref = hub.kind === "city" ? "/locations" : "/locations/countries";
  return (
    <div className="py-14">
      <Breadcrumbs items={[
        { label: "Salaries", href: "/roles" },
        { label: hub.kind === "city" ? "Cities" : "Countries", href: indexHref },
        { label: hub.name },
      ]} />
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <SectionHeader
          kicker={`${kindLabel} · Europe`}
          title={`What ${hub.name}`}
          accent="pays."
        />
        <div className="flex items-center gap-4">
          {hub.rank && (
            <div className="tnum text-sm text-ink-muted">
              #{hub.rank.pos}<span className="text-ink-faint"> of {hub.rank.total} European {hub.kind === "city" ? "cities" : "countries"}</span>
            </div>
          )}
          <TrendBadge trend={hub.trend} />
        </div>
      </div>
      <p className="mt-3 text-[13px] text-ink-muted">
        We track <span className="tnum font-medium text-ink">{hub.trackedN}</span> job ads posted in the last 12 months in {hub.name};{" "}
        <span className="tnum font-medium text-ink">{hub.disclosedN}</span> disclose pay.
      </p>

      <section className="mt-8">
        {hub.overall.spread ? (
          <Card>
            <div className="text-sm text-ink-muted">
              All role families · median <span className="tnum text-ink">{eur(hub.overall.spread.median)}</span> base
            </div>
            <MeasureBar spread={hub.overall.spread} />
          </Card>
        ) : (
          <GatedState n={hub.overall.n} what={hub.name} tracked={hub.trackedN} />
        )}
      </section>

      <div className="mt-16 grid gap-12 md:grid-cols-2">
        <section>
          <SectionHeader kicker="By role" title="What each role family earns here" />
          <div className="mt-5">
            {hub.byRole.length ? (
              <RankTable rows={toPayVMs(hub.byRole.map((r) => ({ ...r, label: familyLabel(r.label) })), (s) => `/roles/${s}`)} />
            ) : (
              <p className="text-sm text-ink-faint">No role family clears the 8-salaried-ad gate here yet.</p>
            )}
          </div>
        </section>
        <section>
          <SectionHeader kicker="Local payers" title="Top payers here" />
          <div className="mt-5">
            {hub.topPayers.length ? (
              <RankTable rows={toPayVMs(hub.topPayers, (s) => `/companies/${s}`)} />
            ) : (
              <p className="text-sm text-ink-faint">Not enough per-company data here yet.</p>
            )}
          </div>
        </section>
      </div>

      {/* Related markets */}
      {related.length > 0 && (
        <section className="mt-16">
          <SectionHeader kicker="Related" title={hub.kind === "city" ? "Other cities" : "Other countries"} />
          <div className="mt-5 flex flex-wrap gap-2">
            {related.map((r) => (
              <Link key={r.href} href={r.href} className="rounded-full border px-3 py-1.5 text-sm text-ink-muted transition-colors hover:text-ink" style={{ background: "var(--surface-1)" }}>
                {r.label}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
