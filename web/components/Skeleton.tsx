// Route-transition skeletons (used by each segment's loading.tsx). Server
// components, no JS. Shapes follow the page they stand in for, so the layout
// doesn't jump when content lands. Reduced motion: static blocks.
const B = ({ className = "", style }: { className?: string; style?: React.CSSProperties }) => (
  <div className={`rounded-lg motion-safe:animate-pulse ${className}`} style={{ background: "var(--surface-2)", ...style }} />
);

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div data-skeleton aria-busy="true" className="pb-4">
      <span className="sr-only" role="status">Loading…</span>
      <div className="pt-8"><B className="h-3 w-44" /></div>
      {children}
    </div>
  );
}

const Tiles = ({ n = 4 }: { n?: number }) => (
  <div className="stat-grid mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="card"><B className="h-3 w-24" /><B className="mt-3 h-7 w-28" /><B className="mt-2 h-3 w-20" /></div>
    ))}
  </div>
);

const Rows = ({ n = 8 }: { n?: number }) => (
  <div className="card mt-6 !p-0">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="flex items-center gap-3 border-t px-4 py-3 first:border-t-0" style={{ borderColor: "var(--border)" }}>
        <B className="h-4 w-5" /><B className="h-5 w-5 rounded-full" /><B className="h-4 flex-1" style={{ maxWidth: `${60 - (i % 4) * 8}%` }} /><B className="ml-auto h-4 w-20" />
      </div>
    ))}
  </div>
);

/** Role / company / role x place: title, stat tiles, map band, list. */
export function DetailSkeleton() {
  return (
    <Shell>
      <div className="mt-6 flex items-center gap-3"><B className="h-11 w-11 rounded-xl" /><B className="h-9 w-72 max-w-[70%]" /></div>
      <B className="mt-4 h-4 w-full max-w-lg" />
      <Tiles />
      <div className="band band-map mt-10 py-10"><B className="h-6 w-64" /><B className="mt-5 h-64 w-full" style={{ background: "rgba(255,255,255,.6)" }} /></div>
      <Rows n={6} />
    </Shell>
  );
}

/** City / country: photo hero, tiles, list. */
export function PlaceSkeleton() {
  return (
    <Shell>
      <div className="card mt-6 !p-0"><B className="h-40 w-full rounded-b-none" /><div className="p-6"><B className="h-10 w-56" /><B className="mt-3 h-4 w-40" /></div></div>
      <Tiles />
      <Rows n={6} />
    </Shell>
  );
}

/** Hubs (roles, cities, countries): headline, tiles, grid of cards. */
export function HubSkeleton() {
  return (
    <Shell>
      <B className="mt-8 h-12 w-3/4 max-w-xl" />
      <B className="mt-4 h-4 w-full max-w-md" />
      <Tiles />
      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="card"><B className="h-4 w-32" /><B className="mt-3 h-6 w-24" /></div>)}
      </div>
    </Shell>
  );
}

/** Ranked tables (companies, leaderboards, compare, account). */
export function TableSkeleton({ title = true }: { title?: boolean }) {
  return (
    <Shell>
      {title && <><B className="mt-8 h-12 w-2/3 max-w-lg" /><B className="mt-4 h-4 w-full max-w-md" /></>}
      <Rows n={10} />
    </Shell>
  );
}
