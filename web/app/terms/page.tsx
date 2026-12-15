import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/blocks";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using SalaryRadar, its accounts and alerts.",
  alternates: { canonical: "/terms" },
};

const UPDATED = "15 December 2026";

export default function Terms() {
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="mt-10 text-[19px] font-semibold">{children}</h2>;
  return (
    <div className="mx-auto max-w-2xl pb-16 leading-relaxed">
      <div className="pt-8"><Breadcrumbs items={[{ label: "Terms" }]} /></div>
      <h1 className="t-h2 mt-6">Terms of use</h1>
      <p className="mt-2 text-[13px] text-ink-faint">Last updated {UPDATED}</p>

      <H>What SalaryRadar is</H>
      <p className="mt-3 text-ink-muted">
        Salary benchmarks for Europe, built from the salaries employers state in their own job ads over the last 12 months, plus clearly
        labelled context such as official statistics and survey data. How every figure is made is set out in the <Link href="/methodology" className="underline">methodology</Link>.
      </p>

      <H>The figures are information, not advice</H>
      <p className="mt-3 text-ink-muted">
        An advertised range is not an offer, and a median is not what any one person will be paid. We work to keep the data accurate and
        say where it is thin, but we can&rsquo;t guarantee it is complete or error-free. Use it as one input to your own decisions.
      </p>

      <H>Accounts</H>
      <p className="mt-3 text-ink-muted">
        An account is free and optional. You sign in with a link sent to your email; keep access to that inbox to yourself, since anyone
        who can open the link can sign in. One account per person. You can delete your account at any time from <Link href="/account" className="underline">your account</Link>.
      </p>

      <H>Alerts</H>
      <p className="mt-3 text-ink-muted">
        Weekly alert emails start only after you confirm them, and every one has a one-click unsubscribe. We may stop or change alerts at any time.
      </p>

      <H>What you submit</H>
      <p className="mt-3 text-ink-muted">
        When you submit a salary, you confirm it is your own and to the best of your knowledge true, and you let us use it, anonymously and
        only inside an aggregate, in the benchmarks. Don&rsquo;t submit anyone else&rsquo;s data or anything confidential you&rsquo;re not
        allowed to share. We review submissions and may reject any of them.
      </p>

      <H>Fair use</H>
      <p className="mt-3 text-ink-muted">
        Don&rsquo;t try to identify individuals from the data, overload the service, or scrape it in bulk. You&rsquo;re welcome to quote and
        link to individual figures with a link back to the page.
      </p>

      <H>Third-party data</H>
      <p className="mt-3 text-ink-muted">
        Some cards show data from others under their own licences, credited where shown, for example the Stack Overflow Developer Survey under
        the Open Database License.
      </p>

      <H>Contact</H>
      <p className="mt-3 text-ink-muted">Questions about these terms: <span className="font-medium text-ink">hello@salaryradar.eu</span>. See also the <Link href="/privacy" className="underline">privacy notice</Link>.</p>
    </div>
  );
}
