import Link from "next/link";
import type { OfficialFigure } from "@/lib/officialStats";

const money = (v: number, c: "GBP" | "EUR") => (c === "GBP" ? "£" : "€") + Math.round(v).toLocaleString("en-IE");

// Deliberately separate from every SalaryRadar figure on the page: own card,
// own heading naming it as official/actual pay, own source link. The number
// here never feeds a median, gate, ranking or schema.
export function OfficialStatsCard({ fig }: { fig: OfficialFigure }) {
  return (
    <section className="mt-8" data-official-stats>
      <div className="rounded-card border border-dashed p-5" style={{ borderColor: "var(--border-strong)" }}>
        <div className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">Context, not part of our figures</div>
        <h2 className="mt-1 text-[16px] font-semibold">
          Official statistics (all employers, actual pay, {fig.year}{fig.provisional ? ", provisional" : ""})
        </h2>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="tnum text-2xl font-semibold">{money(fig.value, fig.currency)}</span>
          <span className="text-[13px] text-ink-muted">{fig.stat} gross annual pay · {fig.geo}</span>
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
          {fig.kind === "ashe" ? (
            <>&ldquo;{fig.group}&rdquo; ({fig.groupCode}), {fig.scope}.</>
          ) : (
            <>All &ldquo;{fig.group}&rdquo; ({fig.groupCode}) — every professional occupation, not only this role — {fig.scope}. Eurostat publishes this survey&rsquo;s annual earnings as a mean and only at this broad level.</>
          )}{" "}
          Source: <a href={fig.url} target="_blank" rel="noopener noreferrer" className="underline">{fig.sourceLabel}</a>.
        </p>
        <p className="mt-2 text-[12px] text-ink-faint">
          Actual pay of employees in an official occupation group, including bonuses — a different measure from the advertised base salaries above, and never blended into them.{" "}
          <Link href="/methodology#official-statistics" className="underline">Why they differ</Link>
        </p>
      </div>
    </section>
  );
}
