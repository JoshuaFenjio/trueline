"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useProgressRouter } from "@/components/RouteProgress";

type Target = { kind: "company"; company: string } | { kind: "role"; role: string } | { kind: "role_city"; role: string; city: string };

// Follow a company, a role, or a role in a city for the weekly alert email.
// Signed out: the button takes you to sign in and back. State is asked from
// the browser, since the page itself is cached for everyone.
export function FollowButton({ target, label }: { target: Target; label: string }) {
  const router = useProgressRouter();
  const path = usePathname();
  const [state, setState] = useState<{ signedIn: boolean; following: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const qs = new URLSearchParams(target as Record<string, string>).toString();

  useEffect(() => {
    fetch(`/api/follows?${qs}`, { cache: "no-store" }).then((r) => r.json()).then(setState).catch(() => setState({ signedIn: false, following: false }));
  }, [qs]);

  async function toggle() {
    if (!state?.signedIn) { router.push(`/signin?next=${encodeURIComponent(path || "/")}`); return; }
    setBusy(true); setNote(null);
    const action = state.following ? "unfollow" : "follow";
    const r = await fetch("/api/follows", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...target, action }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setNote("That didn't work. Try again."); return; }
    setState({ signedIn: true, following: !!j.following });
    if (j.optInSent) setNote("Check your inbox to confirm the weekly email.");
  }

  const following = !!state?.following;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={toggle} disabled={busy || state === null} aria-pressed={following}
        data-follow={following ? "on" : "off"}
        className={`pill-btn ${following ? "!border-[var(--accent)] !text-[var(--accent)]" : ""}`}
        title={following ? `Stop weekly alerts for ${label}` : `Get a weekly email when ${label} changes`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill={following ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        <span>{following ? "Following" : `Follow ${label}`}</span>
      </button>
      {note && <span className="text-[12px] text-ink-muted" role="status">{note}</span>}
    </span>
  );
}
