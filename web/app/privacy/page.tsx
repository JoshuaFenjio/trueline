import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/blocks";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What SalaryRadar collects, why, who processes it, how long we keep it, and how to delete it.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "15 December 2026";

const S = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <section id={id} className="scroll-mt-24">
    <h2 className="mt-10 text-[19px] font-semibold">{title}</h2>
    <div className="mt-3 space-y-3 leading-relaxed text-ink-muted">{children}</div>
  </section>
);

export default function Privacy() {
  return (
    <div className="mx-auto max-w-2xl pb-16">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Privacy" }]} /></div>
      <h1 className="t-h2 mt-6">Privacy notice</h1>
      <p className="mt-2 text-[13px] text-ink-faint">Last updated {UPDATED}</p>
      <p className="mt-4 leading-relaxed text-ink-muted">
        SalaryRadar publishes salary benchmarks built from job ads that employers publish themselves. You can use the whole site without
        an account. This notice covers what we hold when you do more than browse.
      </p>

      <S id="what" title="What we collect and why">
        <ul className="list-disc space-y-2 pl-5">
          <li><b>Account (optional).</b> Your email address, so we can send you sign-in links. There is no password. Purpose: providing the account you asked for.</li>
          <li><b>My salary (optional).</b> The role, level, country, city and base salary you save in your account. Only you can see it. It is never shown to anyone else and never counted in any figure on the site.</li>
          <li><b>Follows and alerts (optional).</b> The companies and roles you follow, and whether you confirmed the weekly email. We only send that email after you confirm it from a link we email you, and every one has a one-click unsubscribe.</li>
          <li><b>Anonymous salary submissions.</b> What you enter on <Link href="/add" className="underline">Add salary</Link>. These are not linked to your account, even when you are signed in. They are reviewed, and only ever published inside an aggregate of at least 3 submissions, as a €5,000 band, never as your exact figure.</li>
          <li><b>Role requests and waitlists.</b> The email you give when you ask us to track a role or join a waitlist, to tell you about that request.</li>
          <li><b>Technical logs.</b> Our hosting provider keeps standard request logs (such as IP address and browser) for security and debugging, for a short period.</li>
        </ul>
      </S>

      <S id="public" title="What is never public">
        <p>No individual&rsquo;s data is ever shown. We publish no counts of accounts, followers or saved salaries. The public figures are built only from employers&rsquo; job ads and from approved anonymous submissions in aggregate.</p>
      </S>

      <S id="cookies" title="Cookies">
        <p>When you sign in we set a session cookie so you stay signed in. It is strictly necessary for the account to work. We don&rsquo;t use advertising or analytics cookies, and nothing on the site tracks you across other websites.</p>
      </S>

      <S id="processors" title="Who processes it for us">
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Supabase</b>: database and sign-in.</li>
          <li><b>Vercel</b>: hosting.</li>
          <li><b>Resend</b>: sending sign-in links and alert emails.</li>
        </ul>
        <p>They process data only to provide those services to us. We don&rsquo;t sell or share your data with anyone else.</p>
      </S>

      <S id="retention" title="How long we keep it">
        <p>Account data stays until you delete your account. Deleting it removes your email, saved salary, follows and alert settings immediately. Anonymous submissions aren&rsquo;t linked to you, so they stay in the review queue or the aggregate.</p>
      </S>

      <S id="rights" title="Your rights">
        <p>
          You can see, correct or delete your saved salary and follows at any time in <Link href="/account" className="underline">your account</Link>, and delete the
          account itself there in one step. For anything else, including a copy of your data or an objection, email{" "}
          <span className="font-medium text-ink">hello@salaryradar.eu</span>. If you&rsquo;re in the EU or UK you can also complain to your data protection authority.
        </p>
      </S>
    </div>
  );
}
