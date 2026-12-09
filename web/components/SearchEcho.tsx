"use client";
import { useSearchParams } from "next/navigation";

// Shown on whatever page /search redirected to. It reads only the redirect's
// own params, so the page itself stays static/ISR.
export function SearchEcho() {
  const sp = useSearchParams();
  const note = sp.get("note");
  if (!sp.get("sq") || !note) return null;
  return (
    <div className="mt-6 rounded-xl border px-4 py-3 text-[13px] leading-relaxed" style={{ background: "var(--accent-soft)", borderColor: "var(--border)" }} data-search-echo>
      <p className="text-ink">{note}.</p>
    </div>
  );
}
