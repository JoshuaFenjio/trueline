# Click-to-content, 10 key routes (production, 2026-12-14)

Measured with `web/scripts/click-timing.mjs`: open a page that links to the route, scroll the link into view, pause, click, time it (1440px, Chrome, median of 3).
*Feedback* = old page gone or loading skeleton shown. *Content* = target URL with its own `<h1>` rendered.

Before = commit ce7da7e (items 1-5 live, no item 6). After = 96fcb46.

| Route | from | feedback before | feedback after | content before | content after |
|---|---|---:|---:|---:|---:|
| `/` | `/roles` | 2969 ms | 67 ms | 2972 ms | 71 ms |
| `/roles` | `/` | 59 ms | 63 ms | 62 ms | 65 ms |
| `/roles/software-engineer` | `/roles` | 2779 ms | 57 ms | 2782 ms | 61 ms |
| `/locations` | `/` | 59 ms | 46 ms | 63 ms | 48 ms |
| `/locations/country/germany` | `/locations/countries` | 2702 ms | 43 ms | 2711 ms | 64 ms |
| `/companies` | `/` | 2109 ms | 51 ms | 2112 ms | 54 ms |
| `/companies/monzo` | `/compare?companies=wise,monzo` | 2368 ms | 57 ms | 2370 ms | 83 ms |
| `/leaderboards` | `/` | 2993 ms | 58 ms | 2998 ms | 62 ms |
| `/compare` | `/` | 291 ms | 55 ms | 293 ms | 57 ms |
| `/methodology` | `/` | 56 ms | 56 ms | 57 ms | 58 ms |

Page weight (HTML, local production build): /methodology 505 → 106 KB, home 1.18 MB → 603 KB, /leaderboards 703 → 304 KB, role page 726 → 277 KB (prod).

Changes: root `loading.tsx` skeleton (also lets `<Link>` prefetch dynamic routes); on-demand ISR (`generateStaticParams() → []`) for role, company, city, country and role × place pages; type-ahead index moved out of every page into `/api/search-index` (loaded on first focus); corpus held in process memory with derived helpers memoised; idle prefetch of the header's menu links.

Note: the after-run waits for `load` + 2.5 s instead of `networkidle` (a background prefetch of a cold dynamic route could hold `networkidle` past 30 s). The click itself is timed identically.
