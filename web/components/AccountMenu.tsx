"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Nav account menu. Pages are cached for everyone, so who is signed in is
// asked from the browser (/api/me) after load. Until it answers, nothing
// renders (no flash of "Sign in" for a signed-in visitor).
let mePromise: Promise<string | null> | null = null;
export function fetchMe(fresh = false): Promise<string | null> {
  if (!mePromise || fresh) mePromise = fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((j) => j.email ?? null).catch(() => null);
  return mePromise;
}

export function AccountMenu({ mobile = false }: { mobile?: boolean }) {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const path = usePathname();
  useEffect(() => { fetchMe(true).then(setEmail); }, [path]);
  if (email === undefined) return <span className={mobile ? "block h-9" : "inline-block w-[68px]"} aria-hidden="true" />;
  if (!email) {
    const next = path && path !== "/signin" ? `?next=${encodeURIComponent(path)}` : "";
    return (
      <Link href={`/signin${next}`} data-account-menu="signed-out"
        className={mobile ? "block rounded-lg px-3 py-2 text-sm text-ink-muted hover:bg-[var(--surface-3)] hover:text-ink" : "rounded-lg px-3 py-2 text-sm text-ink-muted transition-colors hover:text-ink"}>
        Sign in
      </Link>
    );
  }
  const initial = email[0]?.toUpperCase() ?? "?";
  if (mobile) {
    return (
      <div data-account-menu="signed-in">
        <Link href="/account" className="block rounded-lg px-3 py-2 text-sm text-ink-muted hover:bg-[var(--surface-3)] hover:text-ink">Your account</Link>
        <form action="/auth/signout" method="post"><button className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink-muted hover:bg-[var(--surface-3)] hover:text-ink">Sign out</button></form>
      </div>
    );
  }
  return (
    <details className="relative" data-navmenu data-account-menu="signed-in">
      <summary className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full text-sm font-semibold text-white" style={{ background: "var(--accent)" }} aria-label="Account menu">
        {initial}
      </summary>
      <div className="surface absolute right-0 z-50 mt-2 w-60 rounded-xl p-1.5">
        <div className="truncate px-3 py-2 text-[12px] text-ink-faint">{email}</div>
        <Link href="/account" className="block rounded-lg px-3 py-2 text-sm hover:bg-[var(--surface-3)]">Your account</Link>
        <Link href="/account#my-salary" className="block rounded-lg px-3 py-2 text-sm hover:bg-[var(--surface-3)]">My salary</Link>
        <Link href="/account#alerts" className="block rounded-lg px-3 py-2 text-sm hover:bg-[var(--surface-3)]">Alerts</Link>
        <form action="/auth/signout" method="post"><button className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--surface-3)]">Sign out</button></form>
      </div>
    </details>
  );
}
