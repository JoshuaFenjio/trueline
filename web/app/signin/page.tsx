import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Breadcrumbs } from "@/components/blocks";
import { currentUser, safeNext } from "@/lib/auth";
import { requestLink } from "./actions";
import { SubmitButton } from "@/components/SubmitButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false }, alternates: { canonical: "/signin" } };

const ERRORS: Record<string, string> = {
  email: "That doesn't look like an email address. Check it and try again.",
  throttled: "We've just sent a few links to this address. Wait a few minutes, then try again.",
  send: "We couldn't send the email just now. Try again in a minute.",
  link: "That sign-in link has expired or was already used. Ask for a new one below.",
};

export default async function SignIn({ searchParams }: { searchParams: { sent?: string; error?: string; next?: string } }) {
  const next = safeNext(searchParams.next);
  if (await currentUser()) redirect(next);
  const err = searchParams.error ? ERRORS[searchParams.error] : null;
  return (
    <div className="mx-auto max-w-md pb-16">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Sign in" }]} /></div>
      <h1 className="t-h2 mt-6">Sign in or create an account</h1>
      <p className="mt-3 text-ink-muted">
        We email you a one-time link. No password. With an account you can keep your salary private to you, see where it stands,
        and get a weekly email when a company or role you follow changes.
      </p>
      {searchParams.sent ? (
        <div className="card tint-leaf mt-8" data-signin-sent role="status">
          <div className="text-[15px] font-semibold">Check your inbox</div>
          <p className="mt-1 text-[14px] text-ink-muted">If the address is valid, a sign-in link is on its way. It works once and expires in an hour.</p>
          <Link href={`/signin?next=${encodeURIComponent(next)}`} className="mt-3 inline-block text-[13px] text-[var(--accent)] underline">Use a different address</Link>
        </div>
      ) : (
        <form action={requestLink} className="card mt-8 space-y-4" data-signin-form>
          {err && <p className="rounded-lg p-3 text-[13px]" style={{ background: "var(--stone-50)", color: "var(--ember)" }} role="alert">{err}</p>}
          <input type="hidden" name="next" value={next} />
          {/* Honeypot: hidden from people, filled by bots. */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
          <label className="block">
            <span className="text-[13px] font-medium">Email</span>
            <input id="signin-email" name="email" type="email" required autoComplete="email" inputMode="email" className="field mt-1.5 w-full px-3 py-3" placeholder="you@example.com" />
          </label>
          <SubmitButton className="btn-primary w-full rounded-lg px-4 py-3 text-sm font-semibold" pendingLabel="Sending…">Email me a sign-in link</SubmitButton>
          <p className="text-[12px] text-ink-faint">
            By continuing you agree to our <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy notice</Link>.
          </p>
        </form>
      )}
    </div>
  );
}
