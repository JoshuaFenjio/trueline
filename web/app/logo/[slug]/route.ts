import icons from "@/lib/companyIcons.json";
import { slugify } from "@/lib/format";

// /logo/<company-slug> -> 302 to that company's icon: on its own domain, or
// declared by its own homepage (e.g. on its CDN), verified to render
// cross-origin in a real browser by logo_verify_browser.mjs. Domains are only
// ever known ones (curated, earlier verified sweeps, own-domain job ads) —
// never guessed. No verified icon -> a generated letter-mark SVG (200), so
// a page never fires failing image requests. No third-party favicon service.
const BY_SLUG = new Map(Object.entries(icons as Record<string, { icon: string }>).map(([co, v]) => [slugify(co), v.icon]));

export const revalidate = 86400;

function letterMark(slug: string) {
  const ch = (slug.match(/[a-z0-9]/i)?.[0] ?? "?").toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#ECEAE4"/><text x="32" y="33" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="30" font-weight="600" fill="#6B6860" text-anchor="middle" dominant-baseline="central">${ch}</text></svg>`;
}

export function GET(_req: Request, { params }: { params: { slug: string } }) {
  const icon = BY_SLUG.get(params.slug);
  if (!icon) {
    return new Response(letterMark(params.slug), {
      status: 200,
      headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400, s-maxage=86400", "X-Logo": "letter-mark" },
    });
  }
  return new Response(null, { status: 302, headers: { Location: icon, "Cache-Control": "public, max-age=86400, s-maxage=86400" } });
}
