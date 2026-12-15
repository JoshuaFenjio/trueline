import "server-only";

// Branded transactional email templates. Table-based, all-inline CSS — the only
// layout HTML email clients render reliably. The compass mark is inline SVG
// (renders in Apple Mail / Outlook-mac / many clients; Gmail-web strips SVG, so
// the "SalaryRadar" wordmark beside it is the guaranteed-visible fallback).
// Web fonts don't load in most clients, so the Schibsted stack degrades to the
// system sans — intended, not a bug.

const TEAL = "#0f766e";
const TEAL_DEEP = "#0b4f4a";
const INK = "#171614";
const INK_MUTED = "#6b6660";
const PAPER = "#fafaf7";
const BORDER = "#e7e5df";
const FONT =
  "'Schibsted Grotesk',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const TAGLINE = "Honest salary benchmarks for Europe — built only from disclosed pay, never estimates.";

// The brand lockup's green. The lockup owns it; the rest of the mail (links,
// rules, the deep footer text) stays on the site's teal.
const BRAND_GREEN = "#059C62";

// The compass mark, geometry byte-identical to components/BrandMark.tsx, which
// documents where each number came from. FLAT green, not the gradient: SVG
// gradient support across mail clients is not worth betting the mark on.
const MARK = `<svg width="30" height="30" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" style="vertical-align:middle;display:inline-block">
  <path d="M48.25 10.44A27 27 0 0 0 13.24 51.42M21.89 57.03A27 27 0 0 0 51.42 13.24" fill="none" stroke="${BRAND_GREEN}" stroke-width="6"/>
  <path fill-rule="evenodd" fill="${BRAND_GREEN}" d="M27.44 27.82L44.78 18.05L36.56 36.18L18.59 46.63ZM34.08 32A2.08 2.08 0 1 0 29.92 32A2.08 2.08 0 1 0 34.08 32Z"/>
  <circle cx="32" cy="32" r="4.5" fill="none" stroke="${BRAND_GREEN}" stroke-width="4.85"/>
</svg>`;

interface Shell {
  title: string; // preheader + h1
  bodyHtml: string; // inner content (already-escaped)
  cta?: { label: string; href: string };
  preheader?: string;
}

// Escape user-supplied text before it goes anywhere near the HTML body.
export function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string)
  );
}

function shell({ title, bodyHtml, cta, preheader }: Shell): string {
  const button = cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0">
         <tr><td style="border-radius:10px;background:${TEAL}">
           <a href="${cta.href}" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px">${esc(
             cta.label
           )}</a>
         </td></tr>
       </table>`
    : "";
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;padding:0;background:${PAPER};font-family:${FONT};-webkit-font-smoothing:antialiased">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader || title)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};padding:32px 16px">
    <tr><td align="center">
      <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="width:480px;max-width:100%">
        <!-- header -->
        <tr><td style="padding:0 4px 20px">
          ${MARK}
          <span style="font-family:${FONT};font-size:20px;font-weight:800;color:${BRAND_GREEN};letter-spacing:-.035em;vertical-align:middle;margin-left:9px">SalaryRadar</span>
        </td></tr>
        <!-- card -->
        <tr><td style="background:#ffffff;border:1px solid ${BORDER};border-radius:14px;padding:32px">
          <h1 style="margin:0 0 12px;font-family:${FONT};font-size:22px;line-height:1.25;font-weight:700;color:${INK};letter-spacing:-.02em">${esc(
            title
          )}</h1>
          ${bodyHtml}
          ${button}
        </td></tr>
        <!-- footer -->
        <tr><td style="padding:20px 4px 0">
          <p style="margin:0 0 4px;font-family:${FONT};font-size:12px;line-height:1.5;color:${INK_MUTED}">${esc(
            TAGLINE
          )}</p>
          <p style="margin:0;font-family:${FONT};font-size:12px;color:${TEAL_DEEP}">SalaryRadar</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

// --- Magic-link confirmation -------------------------------------------------
export function magicLinkEmail(query: string, matching: number, link: string): {
  subject: string; html: string; text: string;
} {
  const q = esc(query);
  const n = (matching || 0).toLocaleString();
  const subject = `Confirm your request to track "${query}"`;
  const html = shell({
    title: `Confirm your role request`,
    preheader: `Confirm you asked SalaryRadar to track "${query}".`,
    cta: { label: "Confirm my request", href: link },
    bodyHtml: `
      <p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.55;color:${INK}">
        You asked us to track <strong style="color:${TEAL_DEEP}">${q}</strong>. Tap the button to confirm it's really you.
      </p>
      <p style="margin:0;font-family:${FONT};font-size:13px;line-height:1.55;color:${INK_MUTED}">
        We already track <strong>${n}</strong> live postings that may match. We'll classify &ldquo;${q}&rdquo; and email you
        once the slice has enough disclosed pay to publish — a role is a new label on data we largely already hold, not a
        promise of numbers we don't have.
      </p>`,
  });
  const text = [
    `Confirm your role request`,
    ``,
    `You asked SalaryRadar to track "${query}". Confirm it's you:`,
    link,
    ``,
    `We already track ${n} live postings that may match. We'll classify "${query}" and email you once the slice has enough disclosed pay to publish.`,
    ``,
    TAGLINE,
    `SalaryRadar`,
  ].join("\n");
  return { subject, html, text };
}

const P = (html: string, muted = false) =>
  `<p style="margin:0 0 14px;font-family:${FONT};font-size:${muted ? 13 : 15}px;line-height:1.55;color:${muted ? INK_MUTED : INK}">${html}</p>`;

/** Sign-in / sign-up magic link. Same mail for a new or a returning address. */
export function signInEmail(link: string): { subject: string; html: string; text: string } {
  const subject = "Your SalaryRadar sign-in link";
  const html = shell({
    title: "Sign in to SalaryRadar",
    preheader: "One tap to sign in. The link works once and expires in an hour.",
    cta: { label: "Sign in", href: link },
    bodyHtml:
      P("Tap the button to sign in. No password needed; if this is your first time, this creates your account.") +
      P("The link works once and expires in an hour. If you didn't ask for it, ignore this email and nothing happens.", true),
  });
  const text = ["Sign in to SalaryRadar", "", "Open this link to sign in (works once, expires in an hour):", link, "", "If you didn't ask for it, ignore this email.", "", TAGLINE].join("\n");
  return { subject, html, text };
}

/** Double opt-in for the weekly alert digest. */
export function alertsConfirmEmail(link: string): { subject: string; html: string; text: string } {
  const subject = "Confirm your weekly SalaryRadar alerts";
  const html = shell({
    title: "Confirm your weekly alerts",
    preheader: "One tap and we'll email you once a week when something you follow changes.",
    cta: { label: "Yes, send me weekly alerts", href: link },
    bodyHtml:
      P("You followed a company or role on SalaryRadar. Confirm and we'll send one email a week when something you follow has a new salaried job ad or its median moves.") +
      P("Nothing is sent until you confirm. Every alert has a one-click unsubscribe.", true),
  });
  const text = ["Confirm your weekly alerts", "", "Confirm and we'll email you once a week when something you follow changes:", link, "", "Nothing is sent until you confirm.", "", TAGLINE].join("\n");
  return { subject, html, text };
}

export interface DigestItem {
  label: string; // "Wise", "Data Engineer", "Data Engineer in Berlin"
  href: string; // absolute
  newAds: { title: string; place: string; pay: string; url: string | null }[];
  newAdsTotal: number;
  median: { now: number; before: number | null } | null; // only when it changed
}
/** Weekly digest. Only items with something new are passed in. */
export function digestEmail(items: DigestItem[], unsubscribeUrl: string, accountUrl: string): { subject: string; html: string; text: string } {
  const eurS = (n: number) => "€" + Math.round(n).toLocaleString("en-IE");
  const subject = items.length === 1 ? `This week: ${items[0].label}` : `This week: ${items.length} things you follow changed`;
  const blocks = items.map((it) => {
    const med = it.median
      ? `<div style="font-family:${FONT};font-size:14px;color:${INK};margin:4px 0 8px">Median advertised base ${it.median.before != null ? `${eurS(it.median.before)} → ` : ""}<strong>${eurS(it.median.now)}</strong></div>`
      : "";
    const ads = it.newAds.map((a) =>
      `<li style="margin:0 0 6px;font-family:${FONT};font-size:14px;color:${INK}">${a.url ? `<a href="${esc(a.url)}" style="color:${TEAL}">${esc(a.title)}</a>` : esc(a.title)} <span style="color:${INK_MUTED}">· ${esc(a.place)} · ${esc(a.pay)}</span></li>`).join("");
    const more = it.newAdsTotal > it.newAds.length ? `<div style="font-family:${FONT};font-size:13px;color:${INK_MUTED}">+ ${it.newAdsTotal - it.newAds.length} more new salaried ads</div>` : "";
    return `<div style="border-top:1px solid ${BORDER};padding:14px 0">
      <a href="${esc(it.href)}" style="font-family:${FONT};font-size:16px;font-weight:600;color:${INK};text-decoration:none">${esc(it.label)}</a>
      ${med}${it.newAds.length ? `<ul style="margin:6px 0 0;padding-left:18px">${ads}</ul>${more}` : ""}
    </div>`;
  }).join("");
  const html = shell({
    title: "What changed this week",
    preheader: subject,
    bodyHtml: blocks + P(`Manage what you follow in <a href="${esc(accountUrl)}" style="color:${TEAL}">your account</a>. <a href="${esc(unsubscribeUrl)}" style="color:${TEAL}">Unsubscribe</a> in one click.`, true),
  });
  const text = [
    "What changed this week", "",
    ...items.flatMap((it) => [
      it.label + (it.median ? ` — median ${it.median.before != null ? eurS(it.median.before) + " -> " : ""}${eurS(it.median.now)}` : ""),
      ...it.newAds.map((a) => `  - ${a.title} · ${a.place} · ${a.pay}${a.url ? " " + a.url : ""}`),
      it.href, "",
    ]),
    `Manage alerts: ${accountUrl}`, `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");
  return { subject, html, text };
}
