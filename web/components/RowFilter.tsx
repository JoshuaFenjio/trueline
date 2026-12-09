"use client";
import { useEffect, useRef, useState } from "react";

// Type-to-filter for any server-rendered ranking: hides <li> rows whose text
// doesn't contain the query (case/accent-insensitive). Rows keep their
// original rank numbers, so a filtered row still says where it ranks.
const norm = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function RowFilter({ label, children, className = "", selector = "li" }: { label: string; children: React.ReactNode; className?: string; selector?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [shown, setShown] = useState<{ n: number; of: number } | null>(null);
  useEffect(() => {
    const rows = Array.from(ref.current?.querySelectorAll<HTMLElement>(selector) ?? []);
    const needle = norm(q.trim());
    let n = 0;
    for (const r of rows) {
      const hit = !needle || norm(r.textContent || "").includes(needle);
      r.style.display = hit ? "" : "none";
      if (hit) n++;
    }
    setShown(needle ? { n, of: rows.length } : null);
  }, [q, selector]);
  return (
    <div className={className}>
      <div className="mb-3 flex items-center gap-3">
        <input
          type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={`Filter ${label}…`} aria-label={`Filter ${label}`}
          className="field w-full max-w-xs rounded-lg px-3 py-2 text-sm" data-row-filter
        />
        {shown && <span className="tnum shrink-0 text-[12px] text-ink-faint">{shown.n} of {shown.of}</span>}
      </div>
      <div ref={ref}>{children}</div>
      {shown && shown.n === 0 && <p className="py-3 text-sm text-ink-faint">No {label} match &ldquo;{q.trim()}&rdquo; in this ranking.</p>}
    </div>
  );
}
