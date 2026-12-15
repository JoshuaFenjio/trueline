import { NextResponse, type NextRequest } from "next/server";
import { getServiceClient } from "@/lib/admin";
import { getData, type Posting } from "@/lib/data";
import { median } from "@/lib/stats";
import { sendEmail } from "@/lib/email";
import { digestEmail, type DigestItem } from "@/lib/emailTemplates";
import { followLabel, followHref } from "@/lib/alerts";
import { SITE_URL } from "@/lib/site";
import { eurK } from "@/lib/format";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Weekly alert digest (Vercel cron, Mondays — see vercel.json).
//
// Idempotent: a user gets at most one digest per 6 days, whoever triggers
// this and however often, so an unauthenticated call can't spam anyone. When
// CRON_SECRET is set, only Vercel's cron (which sends it) may run it.
//
// Per follow: NEW salaried ads (first seen since their last digest, still
// open) and a median CHANGE (versus the median we last reported, at the same
// gates the site uses: company n>=3, role / role x city n>=8). Nothing new ->
// nothing sent. The first run for a follow only records its baseline median.
const WEEK = 6 * 864e5;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized", { status: 401 });
  const admin = getServiceClient();
  if (!admin) return NextResponse.json({ error: "not configured" }, { status: 500 });

  const now = Date.now();
  const { data: prefs, error } = await admin.from("alert_prefs")
    .select("user_id,email,confirmed_at,last_digest_at,unsubscribe_token")
    .not("confirmed_at", "is", null).is("unsubscribed_at", null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const due = (prefs || []).filter((p) => !p.last_digest_at || now - Date.parse(p.last_digest_at) >= WEEK);
  if (!due.length) return NextResponse.json({ due: 0, sent: 0 });

  const rows = await getData();
  let sent = 0;
  for (const p of due) {
    const since = Date.parse(p.last_digest_at || p.confirmed_at);
    const { data: follows } = await admin.from("follows").select("id,kind,company,role_family,city,last_median").eq("user_id", p.user_id);
    const items: DigestItem[] = [];
    for (const f of follows || []) {
      const pred = (r: Posting) =>
        f.kind === "company" ? r.company === f.company
        : f.kind === "role" ? r.roleFamily === f.role_family
        : r.roleFamily === f.role_family && r.city === f.city;
      const sal = rows.filter((r) => r.annual !== null && pred(r));
      const gate = f.kind === "company" ? 3 : 8;
      const now$ = sal.length >= gate ? Math.round(median(sal.map((r) => r.annual!)) / 1000) * 1000 : null;
      const fresh = sal.filter((r) => r.active && r.firstSeenMs > since).sort((a, b) => b.firstSeenMs - a.firstSeenMs);
      const changed = now$ != null && f.last_median != null && now$ !== f.last_median;
      if (fresh.length || changed) {
        items.push({
          label: followLabel(f), href: SITE_URL + followHref(f),
          newAds: fresh.slice(0, 3).map((r) => ({
            title: r.title, place: r.city ?? r.country ?? "Remote",
            pay: r.band ? `${eurK(r.band.lo)}–${eurK(r.band.hi)}` : eurK(r.annual), url: r.url,
          })),
          newAdsTotal: fresh.length,
          median: changed ? { now: now$!, before: f.last_median } : null,
        });
      }
      if (now$ !== f.last_median) await admin.from("follows").update({ last_median: now$ }).eq("id", f.id);
    }
    if (items.length) {
      const unsub = `${SITE_URL}/alerts/unsubscribe?token=${p.unsubscribe_token}`;
      const mail = digestEmail(items, unsub, `${SITE_URL}/account#alerts`);
      const ok = await sendEmail(p.email, mail.subject, mail.html, mail.text, {
        "List-Unsubscribe": `<${SITE_URL}/api/alerts/unsubscribe?token=${p.unsubscribe_token}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      });
      if (ok) sent++;
    }
    await admin.from("alert_prefs").update({ last_digest_at: new Date(now).toISOString() }).eq("user_id", p.user_id);
  }
  // Counts only — never an address.
  return NextResponse.json({ due: due.length, sent });
}
