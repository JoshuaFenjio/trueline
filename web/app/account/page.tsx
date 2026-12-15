import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Breadcrumbs } from "@/components/blocks";
import { authClient } from "@/lib/auth";
import { listFollows, alertStatus, followLabel, followHref } from "@/lib/alerts";
import { standingFor, getRoleFamilies, getCountryList } from "@/lib/data";
import { familyLabel, roleOptions } from "@/lib/roleNames";
import { LEVELS } from "@/lib/levels";
import { eur } from "@/lib/format";
import { SubmitButton } from "@/components/SubmitButton";
import { saveMySalary, removeMySalary, unfollowAction, resendOptIn, deleteAccount } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false } };

const NOTES: Record<string, string> = {
  saved: "Saved. Only you can see it.",
  removed: "Removed.",
  invalid: "Pick a role and enter an annual base salary in euros.",
  error: "We couldn't save that just now. Try again.",
};

function ordinal(n: number) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

export default async function Account({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const sb = authClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/signin?next=/account");

  const [{ data: mine }, follows, alerts, roles, countries] = await Promise.all([
    sb.from("my_salaries").select("role_family,level,country,city,base_eur,updated_at").eq("user_id", user.id).maybeSingle(),
    listFollows(sb, user.id), alertStatus(user.id), getRoleFamilies(), getCountryList(),
  ]);
  const standing = mine ? await standingFor(mine.role_family, mine.country, mine.base_eur) : null;
  const roleList = roleOptions(roles, "last");
  const countryList = countries.map((c) => c.country).sort();

  return (
    <div className="mx-auto max-w-3xl pb-16">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Your account" }]} /></div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="t-h2">Your account</h1>
          <p className="mt-2 text-ink-muted" data-account-email>Signed in as <span className="font-medium text-ink">{user.email}</span></p>
        </div>
        <form action="/auth/signout" method="post"><button className="pill-btn" type="submit">Sign out</button></form>
      </div>

      {/* My salary */}
      <section id="my-salary" className="card mt-8 scroll-mt-24" data-my-salary>
        <h2 className="text-[17px] font-semibold">My salary</h2>
        <p className="mt-1 text-[13px] text-ink-muted">Private to you. It is never shown to anyone and never counted in any figure on the site.</p>
        {searchParams.salary && NOTES[searchParams.salary] && <p className="mt-3 text-[13px] font-medium text-[var(--accent)]" role="status">{NOTES[searchParams.salary]}</p>}

        {mine && (
          <div className="tint-sea mt-4 rounded-xl border p-4" data-standing>
            {standing ? (
              <>
                <div className="text-[13px] text-ink-muted">Where you stand</div>
                <div className="mt-1 text-[17px] font-semibold">
                  Your base of {eur(mine.base_eur)} is at the {ordinal(standing.percentile)} percentile
                </div>
                <p className="mt-1 text-[13px] text-ink-muted">
                  among {standing.n.toLocaleString("en-IE")} advertised base salaries for {familyLabel(standing.role)} in {standing.place}, from ads posted in the last 12 months
                  (median {eur(standing.median)}).
                  {standing.scope === "europe" && mine.country ? ` ${mine.country} doesn't have 8 salaried ads for this role yet, so this compares you with all of Europe.` : ""}
                </p>
              </>
            ) : (
              <p className="text-[13px] text-ink-muted">There aren&rsquo;t 8 salaried ads for {familyLabel(mine.role_family)} yet, so we can&rsquo;t place your salary. We&rsquo;ll show it here once there are.</p>
            )}
          </div>
        )}

        <form action={saveMySalary} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-[13px] font-medium">Role</span>
            <select id="my-role" name="role_family" required defaultValue={mine?.role_family ?? ""} className="field mt-1.5 w-full px-3 py-2.5">
              <option value="" disabled>Pick a role</option>
              {roleList.map((r) => <option key={r} value={r}>{familyLabel(r)}</option>)}
            </select>
          </label>
          <label className="block"><span className="text-[13px] font-medium">Level</span>
            <select id="my-level" name="level" defaultValue={mine?.level ?? ""} className="field mt-1.5 w-full px-3 py-2.5">
              <option value="">Not sure</option>
              {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="block"><span className="text-[13px] font-medium">Country</span>
            <select id="my-country" name="country" defaultValue={mine?.country ?? ""} className="field mt-1.5 w-full px-3 py-2.5">
              <option value="">Not in the list</option>
              {countryList.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="block"><span className="text-[13px] font-medium">City (optional)</span>
            <input id="my-city" name="city" defaultValue={mine?.city ?? ""} className="field mt-1.5 w-full px-3 py-2.5" maxLength={80} />
          </label>
          <label className="block sm:col-span-2"><span className="text-[13px] font-medium">Annual base salary (EUR, before tax, no bonus)</span>
            <input id="my-base" name="base_eur" type="number" inputMode="numeric" min={1000} max={2000000} step={500} required defaultValue={mine?.base_eur ?? ""} className="field mt-1.5 w-full px-3 py-2.5" />
          </label>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <SubmitButton className="btn-primary rounded-lg px-4 py-2.5 text-sm font-semibold">{mine ? "Update my salary" : "Save my salary"}</SubmitButton>
            {mine && <SubmitButton formAction={removeMySalary} formNoValidate className="pill-btn">Remove it</SubmitButton>}
          </div>
        </form>
        <p className="mt-3 text-[12px] text-ink-faint">
          Want it to count toward the public benchmark? <Link href="/add" className="underline">Submit it anonymously</Link> instead; submissions are reviewed and only ever shown inside an aggregate.
        </p>
      </section>

      {/* Alerts */}
      <section id="alerts" className="card mt-8 scroll-mt-24" data-alerts>
        <h2 className="text-[17px] font-semibold">Alerts</h2>
        <p className="mt-1 text-[13px] text-ink-muted">
          One email a week when something you follow has a new salaried job ad or its median moves. Follow from any company or role page.
        </p>
        <div className="mt-3 text-[13px]" data-alert-status={alerts.state}>
          {alerts.state === "confirmed" && <span className="font-medium text-[var(--mint)]">Weekly email on.</span>}
          {alerts.state === "pending" && (
            <form action={resendOptIn} className="flex flex-wrap items-center gap-2">
              <span>Check your inbox and confirm to start the weekly email.</span>
              <SubmitButton className="text-[var(--accent)] underline">Send the link again</SubmitButton>
            </form>
          )}
          {alerts.state === "unsubscribed" && (
            <form action={resendOptIn} className="flex flex-wrap items-center gap-2">
              <span>You unsubscribed from the weekly email.</span>
              <SubmitButton className="text-[var(--accent)] underline">Turn it back on</SubmitButton>
            </form>
          )}
          {searchParams.alerts === "sent" && <p className="mt-1 text-ink-muted" role="status">Confirmation link sent.</p>}
          {searchParams.alerts === "confirmed" && <p className="mt-1 text-ink-muted" role="status">Confirmed. Your first weekly email comes on Monday.</p>}
        </div>
        {follows.length === 0 ? (
          <p className="mt-4 text-[14px] text-ink-faint">You don&rsquo;t follow anything yet.</p>
        ) : (
          <ul className="mt-4" data-follow-list>
            {follows.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 border-t py-2.5" style={{ borderColor: "var(--border)" }}>
                <div className="min-w-0">
                  <Link href={followHref(f)} className="font-medium hover:text-[var(--accent)]">{followLabel(f)}</Link>
                  <span className="ml-2 text-[12px] text-ink-faint">{f.kind === "company" ? "company" : f.kind === "role" ? "role" : "role in a city"}</span>
                </div>
                <form action={unfollowAction}>
                  <input type="hidden" name="kind" value={f.kind} />
                  {f.company && <input type="hidden" name="company" value={f.company} />}
                  {f.role_family && <input type="hidden" name="role" value={f.role_family} />}
                  {f.city && <input type="hidden" name="city" value={f.city} />}
                  <SubmitButton className="text-[13px] text-ink-muted underline hover:text-ink" ariaLabel={`Unfollow ${followLabel(f)}`}>Unfollow</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Delete */}
      <section id="delete" className="card mt-8 scroll-mt-24">
        <h2 className="text-[17px] font-semibold">Delete my account</h2>
        <p className="mt-1 text-[13px] text-ink-muted">
          Deletes your account, your saved salary, everything you follow and your alert settings, straight away. Anonymous salary submissions you made
          were never linked to your account, so they stay in the review queue or the aggregate.
        </p>
        {searchParams.delete === "confirm" && <p className="mt-2 text-[13px]" style={{ color: "var(--ember)" }} role="alert">Tick the box to confirm.</p>}
        {searchParams.delete === "error" && <p className="mt-2 text-[13px]" style={{ color: "var(--ember)" }} role="alert">We couldn&rsquo;t delete the account just now. Try again, or email us.</p>}
        <form action={deleteAccount} className="mt-4 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-[13px]"><input id="delete-confirm" type="checkbox" name="confirm" value="yes" /> I understand this can&rsquo;t be undone</label>
          <SubmitButton className="rounded-lg border px-4 py-2 text-sm font-semibold" style={{ borderColor: "var(--ember)", color: "var(--ember)" }} pendingLabel="Deleting…">Delete my account</SubmitButton>
        </form>
      </section>
    </div>
  );
}
