import type { Metadata } from "next";
import Link from "next/link";
import { getCityMapData, getLiveStats, getCityIndex, getRoutablePlaces, isConfigured, CONCENTRATION_GATE } from "@/lib/data";
import { SectionHeader, Breadcrumbs, PillButton } from "@/components/blocks";
import { HubExplorer, HubItem } from "@/components/HubExplorer";
import { PlaceTile } from "@/components/PlaceTile";
import { Icon } from "@/components/icons";
import { subregionOf, SUBREGIONS } from "@/lib/subregion";
import { eur, slugify } from "@/lib/format";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const y = new Date().getUTCFullYear();
  const base = { alternates: { canonical: "/locations" } };
  if (!isConfigured) return { ...base, title: `Salaries by City in Europe ${y}` };
  const idx = await getCityIndex();
  const pub = idx.filter((c) => c.median != null);
  const n = pub.reduce((s, c) => s + c.n, 0);
  return {
    ...base,
    title: `Salaries by City in Europe ${y}: ${pub.length} cities ranked`,
    description: `Median advertised base salary in ${pub.length} European cities, ranked, from ${n.toLocaleString("en-IE")} salaried job ads posted in the last 12 months. A city median needs 8 salaried ads before it shows.`,
  };
}

export default async function CitiesIndex() {
  if (!isConfigured) return <p className="py-24 text-center text-ink-muted">Supabase not configured.</p>;
  const [map, stats, cityIdx, places] = await Promise.all([getCityMapData(), getLiveStats(), getCityIndex(), getRoutablePlaces()]);
  // Headline "top-paying" skips markets where one employer supplies most of
  // the ads — the homepage's top-city card already does this, and Cardiff
  // (mostly one bank) was being presented as the best-paying city in Europe.
  const cities = [...map.cities].sort((a, b) => b.median - a.median);
  const topPaying = cities.filter((c) => !c.concentration || c.concentration.share <= CONCENTRATION_GATE);
  const topMarkets = [...map.cities].sort((a, b) => b.n - a.n).slice(0, 6);
  // Every city whose page publishes (median at n>=8 and a routable page) —
  // including ones without map coordinates, which the map data drops.
  const routable = new Set(places.cities);
  const mapCountry = new Map(map.cities.map((c) => [c.city, c.country]));
  const items: HubItem[] = cityIdx.filter((c) => c.median != null && routable.has(c.name))
    .map((c) => ({ name: c.name, slug: c.slug, median: c.median!, n: c.n, flagCountry: mapCountry.get(c.name) ?? null, href: `/locations/${c.slug}` }));

  const regionCounts = SUBREGIONS.map((r) => ({ region: r, n: map.cities.filter((c) => subregionOf(c.country) === r).length })).filter((r) => r.n > 0);

  return (
    <div className="pb-4">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Salaries", href: "/roles" }, { label: "Cities" }]} /></div>

      {/* Hero */}
      <section className="mt-6 grid items-center gap-8 lg:grid-cols-[1fr_.7fr]">
        <div>
          <span className="eyebrow-pill"><span className="eyebrow">{map.cities.length} cities · last 12 months</span></span>
          <h1 className="t-h1 mt-5">Explore pay<br /><span className="accent-italic">by city across Europe.</span></h1>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-ink-muted">Median advertised base by tech hub, from ads posted in the last 12 months on company job boards. A city median needs 8 salaried postings before it shows.</p>
        </div>
        <div className="card-float p-6">
          <div className="text-[12px] text-ink-faint">Cities with job ads in the last 12 months</div>
          <div className="tnum mt-1 text-3xl font-semibold">{map.cities.length}</div>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div><div className="tnum text-lg font-semibold">{eur(topPaying[0]?.median ?? 0)}</div><div className="text-[11px] text-ink-faint">Top-paying: {topPaying[0]?.city}</div></div>
            <div><div className="tnum text-lg font-semibold">{stats.salaried.toLocaleString()}</div><div className="text-[11px] text-ink-faint">Salaried job ads tracked</div></div>
          </div>
        </div>
      </section>

      {/* Top markets */}
      <section className="band band-sea mt-12 py-12">
        <SectionHeader kicker="Top markets" title="Most-tracked cities" />
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {topMarkets.map((c) => (
            <PlaceTile key={c.slug} name={c.city} href={`/locations/${c.slug}`} median={c.median} n={c.n} flagCountry={c.country} />
          ))}
        </div>
      </section>

      {/* Explore */}
      <section className="mt-14">
        <SectionHeader kicker="Explore" title="All tracked cities" />
        <div className="mt-5"><HubExplorer items={items} placeholder="Search a city…" unit="salaried" /></div>
      </section>

      {/* Browse by region */}
      <section className="band band-stone mt-14 py-12">
        <SectionHeader kicker="By region" title="Browse by region" />
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {regionCounts.map((r) => (
            <div key={r.region} className="card">
              <span className="icon-chip"><Icon.globe size={15} /></span>
              <div className="mt-3 text-[15px] font-semibold">{r.region}</div>
              <div className="tnum mt-1 text-[13px] text-ink-faint">{r.n} cities tracked</div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="section-y grid gap-5 md:grid-cols-2">
        <div className="card flex flex-col gap-3"><div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.scale size={15} /></span><span className="text-[15px] font-semibold">Compare countries</span></div><p className="text-[14px] text-ink-muted">Zoom out to the country view across every European market.</p><div className="mt-1"><PillButton href="/locations/countries">All countries</PillButton></div></div>
        <div className="card flex flex-col gap-3"><div className="flex items-center gap-2.5"><span className="icon-chip"><Icon.users size={15} /></span><span className="text-[15px] font-semibold">Add your salary</span></div><p className="text-[14px] text-ink-muted">Help sharpen city benchmarks — anonymously, in a minute.</p><div className="mt-1"><PillButton href="/add">Add your salary</PillButton></div></div>
      </section>
    </div>
  );
}
