"use client";
import { useSearchParams } from "next/navigation";

// Shown on whatever page /search redirected to: what the query matched, any
// words it could not use, and any gate note — so no part of a search is ever
// dropped silently. Reads only the redirect's own params, so the page itself
// stays static/ISR.
export function SearchEcho() {
  const sp = useSearchParams();
  const sq = sp.get("sq");
  if (!sq) return null;
  const m = sp.get("m");
  const x = sp.get("x");
  const note = sp.get("note");
  return (
    <div className="mt-6 rounded-xl border px-4 py-3 text-[13px] leading-relaxed" style={{ background: "var(--accent-soft)", borderColor: "var(--border)" }} data-search-echo>
      <p className="text-ink-muted">
        Results for &ldquo;<span className="font-medium text-ink">{sq}</span>&rdquo;
        {m ? <> — matched <span className="font-semibold text-ink">{m}</span></> : null}.
      </p>
      {x && <p className="mt-0.5 text-ink-muted">Not used: <span className="font-medium text-ink">{x.split(" ").map((w) => `“${w}”`).join(", ")}</span> — we couldn&rsquo;t match {x.includes(" ") ? "these words" : "this word"} to a role, level or place.</p>}
      {note && <p className="mt-0.5 text-ink">{note}.</p>}
    </div>
  );
}
