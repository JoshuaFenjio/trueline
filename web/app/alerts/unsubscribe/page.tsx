import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false, follow: false } };

// The link in every digest lands here. One button, no sign-in. (A plain GET
// never unsubscribes: mail scanners open links, and would unsubscribe people.)
export default function Unsubscribe({ searchParams }: { searchParams: { token?: string; state?: string } }) {
  const state = searchParams.state;
  return (
    <div className="mx-auto max-w-md py-16">
      <h1 className="t-h2">Weekly alerts</h1>
      {state === "done" ? (
        <div data-unsubscribed>
          <p className="mt-3 text-ink-muted">You&rsquo;re unsubscribed. We won&rsquo;t send you the weekly email again.</p>
          <p className="mt-3 text-[13px] text-ink-faint">Changed your mind? Turn it back on from <Link href="/account#alerts" className="underline">your account</Link>.</p>
        </div>
      ) : state === "badlink" || !searchParams.token ? (
        <p className="mt-3 text-ink-muted">That link isn&rsquo;t valid any more. You can manage alerts from <Link href="/account#alerts" className="underline">your account</Link>.</p>
      ) : (
        <form action="/api/alerts/unsubscribe" method="post" className="mt-5">
          <input type="hidden" name="token" value={searchParams.token} />
          <p className="text-ink-muted">Stop the weekly email about companies and roles you follow?</p>
          <button type="submit" className="btn-primary mt-4 rounded-lg px-4 py-2.5 text-sm font-semibold">Unsubscribe</button>
        </form>
      )}
    </div>
  );
}
