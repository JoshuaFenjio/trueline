"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ComposableMap, Geographies, Geography } from "react-simple-maps";
import topo from "@/lib/europe.topo.json";
import type { EuropePayData, CountryPay, CountryFinding } from "@/lib/data";
import { payColor, scoreFromRatio, NO_DATA_FILL } from "@/lib/payScale";
import { PayScaleLegend } from "@/components/PayIndex";
import { Sparkline } from "@/components/Sparkline";
import { RoleTypeahead } from "@/components/RoleTypeahead";
import { searchHref } from "@/lib/parseQuery";
import { levelHeading, type Level } from "@/lib/levels";
import { Flag } from "@/components/Flag";
import { eur, slugify } from "@/lib/format";
import { familyLabel, familySuggestLabel } from "@/lib/roleNames";

// topojson NAME -> our canonical country name
const NAME_ALIAS: Record<string, string> = { "Czech Republic": "Czechia" };

export interface Fact { label: string; value: string }

export function EuropePayMap({
  data, initialRole = "All roles", highlightCountry, withTable = false, facts,
  triptych = false, findings, spark, roleParamMode = false, cityParam, hideRoleSelect = false,
  onCountryClick, selectedCountry = null,
}: {
  data: EuropePayData; initialRole?: string; highlightCountry?: string | null;
  withTable?: boolean; facts?: Fact[];
  triptych?: boolean; findings?: Record<string, CountryFinding | null>; spark?: number[];
  // When true the role selector drives the URL (?role=) so the WHOLE server view
  // — H1, facts strip, sibling modules — recomputes and the link is shareable,
  // instead of only mutating this widget's client state.
  roleParamMode?: boolean; cityParam?: string;
  // Hide only the built-in role combobox (an external picker drives role); the
  // currency toggle stays.
  hideRoleSelect?: boolean;
  // Intercept a country click instead of navigating to the country page. Used
  // by the role pages, where clicking a country should open the role x country
  // view in place rather than leaving for the generic country page.
  onCountryClick?: (country: string) => void;
  selectedCountry?: string | null;
}) {
  const [mounted, setMounted] = useState(false);
  const [role, setRole] = useState(data.data[initialRole] ? initialRole : "All roles");
  const [eurOnly, setEurOnly] = useState(false);
  // A level picked in the role search: the map has no level split, so say so
  // and link to that level's own page (via the gated /search resolver).
  const [levelHint, setLevelHint] = useState<Level | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; name: string; c: CountryPay | null } | null>(null);
  const router = useRouter();
  useEffect(() => setMounted(true), []);
  // Keep the widget in sync when the server hands down a new role (URL-driven
  // navigation reuses this client instance, so a prop change alone won't apply).
  useEffect(() => { if (data.data[initialRole]) setRole(initialRole); }, [initialRole, data]);

  function pickRole(v: string) {
    const nv = v || "All roles";
    if (roleParamMode) {
      const p = new URLSearchParams();
      if (nv !== "All roles") p.set("role", nv);
      if (cityParam) p.set("city", cityParam);
      router.push(`/${p.toString() ? "?" + p.toString() : ""}#results`);
    } else {
      setRole(nv);
    }
  }

  const rp = data.data[role] ?? data.data["All roles"];
  const byCountry = useMemo(() => new Map(rp.countries.map((c) => [c.country, c])), [rp]);
  const lookup = (name: string): CountryPay | null => byCountry.get(NAME_ALIAS[name] ?? name) ?? null;
  const highlight = selectedCountry || highlightCountry || null;
  // Currency mode: normalized (FX-converted to EUR) vs EUR-only (native euros).
  const cMed = (c: CountryPay | null) => (c ? (eurOnly ? c.eurMedian : c.median) : null);
  const cN = (c: CountryPay) => (eurOnly ? c.eurN : c.n);
  const emeaMed = eurOnly ? rp.eurEmeaMedian : rp.emeaMedian;

  const controls = (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      {!hideRoleSelect && (
        <>
          <label className="text-[11px] text-ink-faint">Role family</label>
          <RoleTypeahead roles={data.roles} value={role} onPick={(r, lv) => { pickRole(r); setLevelHint(lv ?? null); }} className="w-52" inputClassName="filter-pill w-full" />
        </>
      )}
      {/* Currency mode: normalized (FX→EUR) vs native-EUR only. Reveals the
          FX-normalization assumption instead of hiding it. */}
      <div className="inline-flex overflow-hidden rounded-full border" style={{ borderColor: "var(--border)" }}>
        {([{ k: false, label: "All currencies" }, { k: true, label: "EUR only" }] as const).map((o) => (
          <button
            key={String(o.k)}
            onClick={() => setEurOnly(o.k)}
            className="px-3 py-1.5 text-xs"
            style={eurOnly === o.k ? { background: "var(--accent)", color: "#fff" } : { color: "var(--ink-muted)" }}
          >
            {o.label}
          </button>
        ))}
      </div>
      <span className="tnum ml-auto text-xs text-ink-faint">{eurOnly ? "EUR-only" : "European"} median {eur(emeaMed)}</span>
      {levelHint && role !== "All roles" && (
        <p className="w-full text-[12px] text-ink-muted" data-level-hint>
          The map shows all levels for {familyLabel(role)}.{" "}
          <Link href={searchHref(levelHeading(levelHint, familyLabel(role)))} className="font-medium text-[var(--accent)]">See {levelHeading(levelHint, familyLabel(role))} pay →</Link>
        </p>
      )}
    </div>
  );

  const mapEl = (
    <div className="relative">
      {mounted ? (
        <ComposableMap
          projection="geoAzimuthalEqualArea"
          projectionConfig={{ rotate: [-10, -53, 0], scale: 950 }}
          width={800} height={600}
          style={{ width: "100%", height: "auto" }}
        >
          <Geographies geography={topo as any}>
            {({ geographies }: any) =>
              geographies.map((geo: any) => {
                const name = geo.properties.NAME as string;
                const c = lookup(name);
                const m = cMed(c);
                const fill = m != null ? payColor(scoreFromRatio(m, emeaMed)) : NO_DATA_FILL;
                const isHi = highlight != null && c?.country === highlight;
                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    onMouseEnter={() => setTip((t) => ({ x: t?.x ?? 0, y: t?.y ?? 0, name, c }))}
                    onMouseMove={(e: any) => {
                      const box = (e.currentTarget.ownerSVGElement.parentElement as HTMLElement).getBoundingClientRect();
                      setTip({ x: e.clientX - box.left, y: e.clientY - box.top, name, c });
                    }}
                    onMouseLeave={() => setTip(null)}
                    onClick={() => { if (!c) return; if (onCountryClick) onCountryClick(c.country); else router.push(`/locations/country/${slugify(c.country)}`); }}
                    style={{
                      default: { fill, stroke: isHi ? "var(--ink)" : "var(--bg)", strokeWidth: isHi ? 1.6 : 0.6, outline: "none", cursor: c ? "pointer" : "default" },
                      hover: { fill, stroke: "var(--ink)", strokeWidth: 1, outline: "none", filter: "brightness(0.94)" },
                      pressed: { fill, outline: "none" },
                    }}
                  />
                );
              })
            }
          </Geographies>
        </ComposableMap>
      ) : (
        <div className="h-[400px] w-full animate-pulse rounded-card" style={{ background: "var(--surface-2)" }} />
      )}

      {tip && (
        <div
          className="pointer-events-none absolute z-20 w-56 rounded-xl border p-3 text-sm shadow-glow"
          style={{ left: Math.min(tip.x + 12, 560), top: tip.y + 12, background: "#fff", borderColor: "var(--border)" }}
        >
          <div className="font-semibold">{tip.c?.country ?? NAME_ALIAS[tip.name] ?? tip.name}</div>
          {tip.c && cMed(tip.c) != null ? (
            <>
              <div className="tnum mt-1 text-ink">{eur(cMed(tip.c)!)} <span className="text-ink-faint">median · n={cN(tip.c)}</span></div>
              {tip.c.concentration && tip.c.concentration.share > 0.6 && (
                <div className="mt-0.5 text-[11px] text-ink-faint">mostly {tip.c.concentration.company}</div>
              )}
              {tip.c.topPayers.length > 0 && (
                <ul className="mt-2 space-y-0.5 border-t pt-2 text-xs" style={{ borderColor: "var(--border)" }}>
                  {tip.c.topPayers.map((p) => (
                    <li key={p.company} className="flex justify-between gap-2">
                      <span className="truncate text-ink-muted">{p.company}</span>
                      <span className="tnum shrink-0">{eur(p.median)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="mt-1 text-xs text-ink-faint">{eurOnly ? "No EUR-only data yet" : "No data yet"}{tip.c ? ` · n=${cN(tip.c)}` : ""}</div>
          )}
        </div>
      )}
    </div>
  );

  const legendEl = (
    <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
      <span className="text-[11px] text-ink-faint">vs European median</span>
      <PayScaleLegend />
      <span className="flex items-center gap-1.5 text-[11px]">
        <i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: NO_DATA_FILL }} />
        <span className="text-ink">No data yet</span>
      </span>
    </div>
  );

  if (!withTable && !triptych) {
    return <div>{controls}{mapEl}{legendEl}</div>;
  }

  // Table-beside-map: ranked country table (always visible) + map (lg+ only).
  const ranked = [...rp.countries].filter((c) => cMed(c) != null).sort((a, b) => cMed(b)! - cMed(a)!);
  const maxMed = Math.max(1, ...ranked.map((c) => cMed(c)!));

  // Compact ranked table (used in the triptych left column).
  const tableEl = (
    <div className="card overflow-hidden !p-0">
      <div className="flex items-center gap-3 border-b px-4 py-2.5 text-[12px] text-ink-faint" style={{ borderColor: "var(--border)" }}>
        <span className="w-5 text-right">#</span><span className="flex-1">Country</span>
        <span className="w-20 text-right">Median base</span>
      </div>
      <ol>
        {ranked.slice(0, 12).map((c, i) => (
          <li key={c.country} className="border-t" style={{ borderColor: "var(--border)" }}>
            <CountryRow country={c.country} onPick={onCountryClick} className="flex items-center gap-3 px-4 py-2 transition-colors hover:bg-[var(--band)]" style={{ background: c.country === highlight ? "var(--accent-soft)" : undefined }}>
              <span className="tnum w-5 text-right text-sm text-ink-faint">{i + 1}</span>
              <Flag country={c.country} />
              <span className="min-w-0 flex-1">
                <span className="text-sm">{c.country}</span>
                <span className="tnum ml-2 text-[11px] text-ink-faint">n={cN(c)}</span>
                <span className="rank-track mt-1.5 block">
                  <span className="rank-fill" style={{ width: `${(cMed(c)! / maxMed) * 100}%`, background: payColor(scoreFromRatio(cMed(c)!, emeaMed)) }} />
                </span>
              </span>
              <span className="tnum w-20 text-right text-sm font-semibold">{eur(cMed(c)!)}</span>
            </CountryRow>
          </li>
        ))}
        {ranked.length === 0 && <li className="px-4 py-6 text-sm text-ink-faint">No country clears the 8-salaried-ad gate for this role family yet.</li>}
      </ol>
      <Link href="/locations/countries" className="arrow-link flex items-center justify-center gap-1 border-t px-4 py-2.5 text-xs" style={{ borderColor: "var(--border)" }}>
        View all countries <span className="arw">→</span>
      </Link>
    </div>
  );

  // Legend as a row of coloured dots (sits under the map on the band).
  const dotsLegend = (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
      <span className="text-[11px] text-ink-faint">vs European median</span>
      <PayScaleLegend />
      <span className="flex items-center gap-1.5 text-[11px]">
        <i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: NO_DATA_FILL }} />
        <span className="text-ink">No data yet</span>
      </span>
    </div>
  );

  // Insight card — reactive to the role selector. Finding is computed at build
  // time (top country vs EMEA median) and passed in via `findings`.
  const finding = findings?.[role] ?? null;
  const insightEl = (
    <div className="card-float flex h-full flex-col p-5">
      <div className="eyebrow">Insight</div>
      {spark && spark.length >= 2 && (
        <div className="mt-3"><Sparkline values={spark} width={220} height={36} className="w-full" /></div>
      )}
      {finding ? (
        <>
          <p className="mt-4 text-lg font-semibold leading-snug">
            {finding.country} pays{" "}
            <span className="tnum" style={{ color: finding.deltaPct >= 0 ? "var(--mint)" : "var(--ember)" }}>
              {finding.deltaPct >= 0 ? "+" : ""}{finding.deltaPct}%
            </span>{" "}
            {finding.deltaPct >= 0 ? "above" : "below"} the European median for {role === "All roles" ? "all role families" : familyLabel(role)}.
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            Median <span className="tnum text-ink">{eur(finding.median)}</span> base here versus{" "}
            <span className="tnum text-ink">{eur(rp.emeaMedian)}</span> across Europe.
          </p>
          <p className="mt-1 text-sm text-ink-muted">From <span className="tnum text-ink">{finding.n}</span> salaried postings that clear the gate.</p>
          <div className="mt-5">
            <Link href={`/locations/country/${finding.slug}`} className="pill-btn">
              <span>Explore {finding.country}</span><span className="arw">→</span>
            </Link>
          </div>
        </>
      ) : (
        <p className="mt-4 text-sm text-ink-muted">Not enough data to name a leader for {role === "All roles" ? "all role families" : familyLabel(role)} yet. We name a leader once a country has 15 salaried ads (the table lists every country from 8).</p>
      )}
    </div>
  );

  if (triptych) {
    return (
      <div>
        {controls}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)_minmax(0,0.85fr)] lg:items-start">
          <div>{tableEl}</div>
          {/* map sits directly on the band, no card */}
          <div className="hidden min-h-[420px] lg:block">{mapEl}{dotsLegend}</div>
          <div>{insightEl}</div>
        </div>
      </div>
    );
  }
  return (
    <div>
      {facts && facts.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-x-8 gap-y-3">
          {facts.map((f) => (
            <div key={f.label}>
              <div className="tnum text-lg font-semibold">{f.value}</div>
              <div className="text-[11px] text-ink-faint">{f.label}</div>
            </div>
          ))}
        </div>
      )}
      {controls}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="surface overflow-hidden rounded-card">
          <div className="flex items-center gap-3 border-b px-4 py-2.5 text-[11px] text-ink-faint" style={{ borderColor: "var(--border)" }}>
            <span className="w-5 text-right">#</span><span className="flex-1">Country</span>
            <span className="w-24 text-right">Median base</span><span className="hidden w-12 text-right sm:block">Ads</span>
          </div>
          <ol>
            {ranked.map((c, i) => (
              <li key={c.country} className="border-t" style={{ borderColor: "var(--border)" }}>
                <CountryRow country={c.country} onPick={onCountryClick} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--band)]" style={{ background: c.country === highlight ? "var(--accent-soft)" : undefined }}>
                  <span className="tnum w-5 text-right text-sm text-ink-faint">{i + 1}</span>
                  <Flag country={c.country} />
                  <span className="min-w-0 flex-1">
                    <span className="truncate">{c.country}</span>
                    {c.concentration && c.concentration.share > 0.6 && <span className="ml-2 text-xs text-ink-faint">mostly {c.concentration.company}</span>}
                    <span className="relative mt-1.5 block h-1.5 overflow-hidden rounded-full" style={{ background: "var(--surface-3)" }}>
                      <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(cMed(c)! / maxMed) * 100}%`, background: payColor(scoreFromRatio(cMed(c)!, emeaMed)) }} />
                    </span>
                  </span>
                  <span className="tnum w-24 text-right font-semibold">{eur(cMed(c)!)}</span>
                  <span className="tnum hidden w-12 text-right text-sm text-ink-faint sm:block">{cN(c)}</span>
                </CountryRow>
              </li>
            ))}
            {ranked.length === 0 && <li className="px-4 py-6 text-sm text-ink-faint">No country clears the 8-salaried-ad gate for this role family yet.</li>}
          </ol>
        </div>
        <div className="hidden lg:block">{mapEl}{legendEl}</div>
      </div>
    </div>
  );
}

// One country row: a link to the country page by default, a button when the
// host page wants to handle the click itself (role x country view in place).
function CountryRow({
  country, onPick, className, style, children,
}: {
  country: string; onPick?: (c: string) => void;
  className?: string; style?: React.CSSProperties; children: React.ReactNode;
}) {
  if (onPick) {
    return (
      <button type="button" onClick={() => onPick(country)} className={`w-full text-left ${className ?? ""}`} style={style}>
        {children}
      </button>
    );
  }
  return <Link href={`/locations/country/${slugify(country)}`} className={className} style={style}>{children}</Link>;
}
