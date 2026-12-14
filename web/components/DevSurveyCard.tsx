import Link from "next/link";
import { Flag } from "@/components/Flag";
import { DEV_SURVEY_META, type DevSurveyFigure } from "@/lib/devSurvey";
import { eur } from "@/lib/format";

// Its own card, its own heading naming it self-reported, its own source and
// licence notice (ODbL 4.3). The number never feeds any SalaryRadar figure.
export function DevSurveyCard({ fig, label }: { fig: DevSurveyFigure; label: string }) {
  const m = DEV_SURVEY_META;
  return (
    <section className="mt-8" data-dev-survey>
      <div className="rounded-card border border-dashed p-5" style={{ borderColor: "var(--border-strong)" }}>
        <div className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">Context, not part of our figures</div>
        <h2 className="mt-1 text-[16px] font-semibold">Developer survey (self-reported, {fig.year})</h2>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="tnum text-2xl font-semibold">{eur(fig.median)}</span>
          <span className="text-[13px] text-ink-muted">
            median total compensation · {label} · {fig.place} · {fig.n.toLocaleString("en-IE")} respondents
          </span>
        </div>
        {fig.p25 != null && fig.p75 != null && (
          <div className="tnum mt-1 text-[13px] text-ink-muted">Middle 50%: {eur(fig.p25)}–{eur(fig.p75)}</div>
        )}
        {fig.countries.length > 0 && (
          <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
            {fig.countries.slice(0, 8).map((c) => (
              <li key={c.country} className="flex items-center gap-2 border-t py-1.5 text-[13px]" style={{ borderColor: "var(--border)" }}>
                <Flag country={c.country} />
                <span className="min-w-0 flex-1">{c.country}</span>
                <span className="tnum text-ink-faint">n={c.n}</span>
                <span className="tnum w-20 text-right font-medium">{eur(c.median)}</span>
              </li>
            ))}
          </ul>
        )}
        {fig.earlier.length > 0 && (
          <p className="tnum mt-2 text-[12px] text-ink-faint">
            Earlier surveys: {fig.earlier.map((e) => `${e.year} ${eur(e.median)} (n=${e.n.toLocaleString("en-IE")})`).join(" · ")}
          </p>
        )}
        <p className="mt-3 text-[12px] leading-relaxed text-ink-faint">
          What full-time developers in Europe told the survey they earn in total (salary plus bonuses), converted to euros — not advertised
          base pay, and never blended into the figures above. Shown only where at least {m.gate} respondents match.{" "}
          <Link href="/methodology#developer-survey" className="underline">How we use it</Link>
        </p>
        <p className="mt-1.5 text-[11px] text-ink-faint">
          Contains information from the <a href={m.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{m.source}</a>,
          which is made available here under the <a href={m.licenceUrl} target="_blank" rel="noopener noreferrer" className="underline">{m.licence}</a>.
        </p>
      </div>
    </section>
  );
}
