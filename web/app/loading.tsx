// Shown the instant a link is clicked, while the next page renders on the
// server. It also lets <Link> prefetch dynamic routes up to this boundary, so
// the click itself never waits on the network. Shape mirrors a typical page:
// breadcrumb, title, stat cards, a content card. Reduced-motion users get a
// static placeholder (animate-pulse is disabled by motion-safe).
export default function Loading() {
  const block = "rounded-lg motion-safe:animate-pulse";
  const tint = { background: "var(--surface-2)" };
  return (
    <div data-skeleton aria-busy="true" aria-live="polite" className="pb-4">
      <span className="sr-only">Loading…</span>
      <div className="pt-8"><div className={`${block} h-3 w-40`} style={tint} /></div>
      <div className={`${block} mt-8 h-10 w-3/4 max-w-xl`} style={tint} />
      <div className={`${block} mt-4 h-4 w-full max-w-lg`} style={tint} />
      <div className="stat-grid mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card">
            <div className={`${block} h-3 w-24`} style={tint} />
            <div className={`${block} mt-3 h-7 w-28`} style={tint} />
          </div>
        ))}
      </div>
      <div className="card mt-8">
        <div className={`${block} h-4 w-48`} style={tint} />
        <div className={`${block} mt-5 h-56 w-full`} style={tint} />
      </div>
    </div>
  );
}
