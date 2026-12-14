"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { parseQuery } from "@/lib/parseQuery";
import { familyLabel, roleOptions } from "@/lib/roleNames";
import { levelHeading, type Level } from "@/lib/levels";

// Role picker with the SAME understanding as the main search: lib/parseQuery
// (synonyms, levels — "lead" → Staff+, "head of" → Director — and the
// level-word role phrases), plus plain substring matches on family names.
// No match → the same "Request it" loop as the main search, plus "Add your
// salary". Used by the Europe pay map's role selector.
type Sug = { role: string; level?: Level; label: string };

export function RoleTypeahead({
  roles, value, onPick, placeholder = "All roles", allValue = "All roles", className = "", inputClassName = "",
}: {
  roles: string[]; value: string; onPick: (role: string, level?: Level) => void;
  placeholder?: string; allValue?: string; className?: string; inputClassName?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const qt = q.trim();

  // Every role, alphabetical, "Other" left out; the list scrolls.
  const sorted = useMemo(() => roleOptions(roles), [roles]);
  const sugs = useMemo<Sug[]>(() => {
    const out: Sug[] = [];
    if (!qt) return sorted.map((r) => ({ role: r, label: familyLabel(r) }));
    // The parsed match (which understands levels and synonyms) leads; then
    // every role whose name contains the text, prefix matches first.
    const p = parseQuery(qt, { roles: sorted, cities: [], companies: [] });
    if (p.role && p.role !== "Other") out.push({ role: p.role, level: p.level, label: p.level ? levelHeading(p.level, familyLabel(p.role)) : familyLabel(p.role) });
    const s = qt.toLowerCase();
    const hits = sorted.filter((r) => !out.some((o) => o.role === r && !o.level) && `${r} ${familyLabel(r)}`.toLowerCase().includes(s));
    const starts = (r: string) => (familyLabel(r).toLowerCase().startsWith(s) || familyLabel(r).toLowerCase().includes(" " + s) ? 0 : 1);
    hits.sort((a, b) => starts(a) - starts(b));
    for (const r of hits) out.push({ role: r, label: familyLabel(r) });
    return out;
  }, [qt, sorted]);
  const noMatch = qt.length >= 2 && sugs.length === 0;

  function pick(s: Sug | null) {
    if (s) onPick(s.role, s.level); else onPick(allValue);
    setQ(""); setOpen(false); setActive(-1);
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, sugs.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (sugs.length) pick(sugs[Math.max(active, 0)]); }
    else if (e.key === "Escape") setOpen(false);
  }

  const shown = open ? q : value === allValue ? "" : familyLabel(value);
  return (
    <div className={`relative ${className}`}>
      <input
        role="combobox" aria-expanded={open} aria-autocomplete="list" aria-label="Role"
        value={shown} placeholder={placeholder}
        onFocus={() => { setOpen(true); setQ(""); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }}
        onKeyDown={onKey}
        className={inputClassName}
      />
      {open && (
        <ul role="listbox" className="surface absolute z-40 mt-1.5 max-h-80 w-72 max-w-[85vw] overflow-auto rounded-xl border p-1 shadow-glow">
          {!qt && (
            <li role="option" aria-selected={false}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(null); }} className="w-full rounded-lg px-3 py-2 text-left text-sm text-ink-muted hover:bg-[var(--surface-3)]">{placeholder}</button>
            </li>
          )}
          {sugs.map((s, i) => (
            <li key={s.role + (s.level ?? "")} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(s); }} onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${i === active ? "bg-[var(--surface-3)]" : ""}`}>
                <span className="min-w-0 flex-1 truncate">{s.label}</span>
                {s.level && <span className="shrink-0 text-[10px] text-ink-faint">role · level</span>}
              </button>
            </li>
          ))}
          {noMatch && (
            <li className="px-3 py-2 text-sm">
              <span className="text-ink-muted">We don&rsquo;t track &ldquo;<span className="font-medium text-ink">{qt}</span>&rdquo; yet.</span>
              <span className="mt-1.5 flex flex-wrap gap-3">
                <Link href={`/request?q=${encodeURIComponent(qt.slice(0, 120))}`} className="font-medium text-[var(--accent)]">Request it →</Link>
                <Link href="/add" className="font-medium text-[var(--accent)]">Add your salary →</Link>
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
