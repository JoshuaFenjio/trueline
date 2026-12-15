"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useProgressRouter, LANDED } from "@/components/RouteProgress";
import { parseQuery, searchHref } from "@/lib/parseQuery";
import { levelHeading } from "@/lib/levels";
import { Combobox } from "@/components/Combobox";
import { slugify } from "@/lib/format";
import { familySuggestLabel, familyLabel } from "@/lib/roleNames";
import { CompanyLogo } from "@/components/CompanyLogo";
import { Flag } from "@/components/Flag";

interface Props {
  roles?: string[];
  cities?: { label: string; n: number }[];
  companies?: { name: string; slug: string }[];
  countries?: string[];
  compact?: boolean; // nav variant: single input, no location select
  // Lazy mode: no lists in the page; fetched once from this URL the first
  // time someone points at or focuses the search box.
  indexUrl?: string;
}
type Index = { roles: string[]; cities: { label: string; n: number }[]; companies: { name: string; slug: string }[]; countries: string[] };
const EMPTY: Index = { roles: [], cities: [], companies: [], countries: [] };
let indexPromise: Promise<Index> | null = null; // one fetch per page view, shared by every search box
type Sug = { kind: "role family" | "role · level" | "company" | "city"; label: string; href?: string; role?: string };

export function SmartSearch(props: Props) {
  const { compact = false, indexUrl } = props;
  const [fetched, setFetched] = useState<Index | null>(null);
  const loadIndex = useCallback(() => {
    if (!indexUrl || fetched) return;
    indexPromise ||= fetch(indexUrl).then((r) => r.json() as Promise<Index>).catch(() => { indexPromise = null; return EMPTY; });
    indexPromise.then(setFetched);
  }, [indexUrl, fetched]);
  const src = fetched ?? EMPTY;
  const roles = props.roles ?? src.roles;
  const cities = props.cities ?? src.cities;
  const companies = props.companies ?? src.companies;
  const countries = props.countries ?? src.countries;
  const router = useProgressRouter();
  // Pending: a search was sent and the next page is on its way. Shown as a
  // spinner the instant Enter / Search / a suggestion is chosen; cleared when
  // the URL changes (or after 10 s, should the navigation never land).
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const clear = () => setPending(false);
    window.addEventListener(LANDED, clear);
    return () => window.removeEventListener(LANDED, clear);
  }, []);
  useEffect(() => { if (!pending) return; const t = setTimeout(() => setPending(false), 10000); return () => clearTimeout(t); }, [pending]);
  const go = (href: string) => { setPending(true); router.push(href); };
  const [q, setQ] = useState("");
  const [location, setLocation] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const locationOptions = useMemo(() => [...cities.map((c) => c.label), ...countries], [cities, countries]);

  // Type-ahead: companies first (jump straight to the page), then roles. The
  // compact nav variant also suggests cities since it has no location select.
  const suggestions = useMemo<Sug[]>(() => {
    const s = q.toLowerCase().trim();
    if (s.length < 2) return [];
    const out: Sug[] = [];
    // Parsed suggestion first: "senior software engineer berlin" -> the role at
    // that level (and place). Resolved server-side by /search against the gates.
    const parsed = parseQuery(q, { roles, cities, companies: [], countries });
    if (parsed.role && (parsed.level || parsed.city || parsed.country)) {
      const base = parsed.level ? levelHeading(parsed.level, familyLabel(parsed.role)) : familyLabel(parsed.role);
      const where = parsed.city ?? parsed.country;
      out.push({ kind: parsed.level ? "role · level" : "role family", label: where ? `${base} in ${where}` : base, href: searchHref(q, compact ? undefined : location) });
    } else if (parsed.role && !`${parsed.role} ${familyLabel(parsed.role)}`.toLowerCase().includes(s)) {
      out.push({ kind: "role family", label: familySuggestLabel(parsed.role), role: parsed.role });
    }
    for (const c of companies) {
      if (c.name.toLowerCase().includes(s)) out.push({ kind: "company", label: c.name, href: `/companies/${c.slug}` });
      if (out.filter((x) => x.kind === "company").length >= 4) break;
    }
    for (const r of roles) {
      if (r === "Other") continue; // a bucket, not a role
      // Match the stored key OR its display name, so "backend engineer" finds
      // the family stored as "Backend".
      if (`${r} ${familyLabel(r)}`.toLowerCase().includes(s)) {
        out.push({ kind: "role family", label: familySuggestLabel(r), role: r });
      }
      if (out.filter((x) => x.kind === "role family").length >= 4) break;
    }
    if (compact) {
      for (const c of cities) {
        if (c.label.toLowerCase().includes(s.split(" ").pop() || s)) out.push({ kind: "city", label: c.label, href: `/locations/${slugify(c.label)}` });
        if (out.filter((x) => x.kind === "city").length >= 3) break;
      }
    }
    return out.slice(0, 8);
  }, [q, roles, cities, companies, countries, compact, location]);

  // No role family matches the typed query → offer the request loop.
  const qt = q.trim();
  // Only when neither a substring nor the parser (role / level / place) finds anything.
  const parsedNow = useMemo(() => parseQuery(qt, { roles, cities, companies: [], countries }), [qt, roles, cities, countries]);
  const noRoleMatch = qt.length >= 2 && roles.length > 0 // not while the lazy index is still loading
    && !roles.some((r) => `${r} ${familyLabel(r)}`.toLowerCase().includes(qt.toLowerCase()))
    && !parsedNow.role && !parsedNow.city && !parsedNow.country;

  function requestRole() {
    router.push(`/request?q=${encodeURIComponent(qt.slice(0, 120))}`);
    setOpen(false);
  }

  // Everything resolves server-side in /search (gates + "what matched" note).
  function submit() {
    if (!qt && !location) return;
    go(searchHref(qt, compact ? undefined : location));
    setOpen(false);
  }

  function pick(s: Sug) {
    if (s.href) { go(s.href); setOpen(false); return; }
    if (s.role) { setQ(familyLabel(s.role)); go(searchHref(familyLabel(s.role), compact ? undefined : location)); setOpen(false); }
  }

  function onKey(e: React.KeyboardEvent) {
    if (open && suggestions.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, suggestions.length - 1)); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); return; }
      if (e.key === "Enter") { e.preventDefault(); active >= 0 ? pick(suggestions[active]) : submit(); return; }
      if (e.key === "Escape") { setOpen(false); return; }
    } else if (e.key === "Enter") submit();
  }

  const dropdown = open && (suggestions.length > 0 || noRoleMatch) && (
    <div className="surface absolute z-30 mt-2 w-full overflow-hidden rounded-xl border p-1 shadow-glow">
      {suggestions.map((s, i) => (
        <button
          key={s.kind + s.label}
          onMouseDown={(e) => { e.preventDefault(); pick(s); }}
          onMouseEnter={() => setActive(i)}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm ${i === active ? "bg-[var(--surface-3)]" : ""}`}
        >
          {/* Company rows carry their logo; the same resolution chain and the
              same letter-mark fallback as everywhere else, so a row never
              shows a broken image. */}
          {s.kind === "company" && <CompanyLogo name={s.label} size={18} rounded="rounded" />}
          <span className="min-w-0 flex-1 truncate">{s.label}</span>
          <span className="shrink-0 text-[10px] text-ink-faint">{s.kind === "role family" ? "role" : s.kind}</span>
        </button>
      ))}
      {noRoleMatch && (
        <button
          onMouseDown={(e) => { e.preventDefault(); requestRole(); }}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm"
          style={{ borderTop: suggestions.length ? "1px solid var(--border)" : undefined }}
        >
          <span className="text-ink-muted">We don&rsquo;t track &ldquo;<span className="font-medium text-ink">{qt}</span>&rdquo; yet</span>
          <span className="shrink-0 font-medium text-[var(--accent)]">Request it →</span>
        </button>
      )}
    </div>
  );

  if (compact) {
    return (
      <div ref={boxRef} onPointerEnter={loadIndex} onFocusCapture={loadIndex} className="relative">
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }}
          onKeyDown={onKey}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search role, city, company…"
          className="field w-full rounded-lg px-3 py-2 pr-8 text-sm md:w-52"
          aria-label="Search roles, cities, or companies"
          aria-busy={pending}
        />
        {pending && <span className="spinner absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-[var(--accent)]" role="status" aria-label="Searching" data-search-pending />}
        {dropdown}
      </div>
    );
  }

  return (
    <div ref={boxRef} onPointerEnter={loadIndex} onFocusCapture={loadIndex} className="relative">
      {/* One instrument: bare role input | hairline | bare location | button.
          Below xl the hero's 45% column can't fit all three on one line without
          clipping the role placeholder, so it stacks: role on top, location +
          button under. */}
      <div
        className="surface flex flex-col gap-2 rounded-xl p-2 xl:flex-row xl:items-center xl:gap-0 xl:p-1.5 xl:pl-4"
        style={{ borderColor: "var(--border-strong)" }}
      >
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }}
          onKeyDown={onKey}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search a role or company…"
          className="w-full min-w-0 bg-transparent px-2 py-2.5 text-[15px] outline-none placeholder:text-ink-faint xl:flex-1 xl:px-0"
          aria-label="Search roles or companies"
        />
        <span className="mx-1 hidden h-7 w-px shrink-0 xl:block" style={{ background: "var(--border)" }} />
        {/* xl:contents dissolves this row back into the bar's flex line. */}
        <div className="flex items-center gap-2 xl:contents">
          {/* Same size and family as the role input so the two segments read as
              one instrument; 8.5rem fits "All locations" and leaves the role
              placeholder room to render in full at the hero's 45% column. */}
          <Combobox
            options={locationOptions}
            value={location}
            onChange={setLocation}
            placeholder="All locations"
            className="min-w-0 flex-1 xl:w-[8.5rem] xl:flex-none xl:shrink-0"
            inputClassName="w-full border-0 bg-transparent py-2.5 pl-2 pr-1 text-[15px] text-ink-muted outline-none placeholder:text-ink-faint"
          />
          <button onClick={submit} disabled={pending} aria-busy={pending} className="btn-primary inline-flex shrink-0 items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold xl:ml-1.5">
            {pending && <span className="spinner text-[13px]" role="status" aria-label="Searching" data-search-pending />}
            <span>Search</span>
          </button>
        </div>
      </div>
      {dropdown}
    </div>
  );
}
