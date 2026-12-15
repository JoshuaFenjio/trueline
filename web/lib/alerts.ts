import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getServiceClient } from "./admin";
import { sendEmail } from "./email";
import { alertsConfirmEmail } from "./emailTemplates";
import { SITE_URL } from "./site";
import { slugify } from "./format";
import { familyLabel } from "./roleNames";

// What someone can follow. Stored by name (company / role family / city), the
// same keys the data layer uses, so the digest can recompute each one.
export type FollowKind = "company" | "role" | "role_city";
export interface FollowTarget { kind: FollowKind; company?: string | null; role?: string | null; city?: string | null }
export interface FollowRow { id: number; kind: FollowKind; company: string | null; role_family: string | null; city: string | null; created_at: string }

export function parseTarget(o: any): FollowTarget | null {
  const kind = o?.kind as FollowKind;
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);
  if (kind === "company" && s(o.company)) return { kind, company: s(o.company) };
  if (kind === "role" && s(o.role)) return { kind, role: s(o.role) };
  if (kind === "role_city" && s(o.role) && s(o.city)) return { kind, role: s(o.role), city: s(o.city) };
  return null;
}

const cols = (t: FollowTarget) => ({ kind: t.kind, company: t.company ?? null, role_family: t.role ?? null, city: t.city ?? null });

export function followLabel(f: { kind: string; company: string | null; role_family: string | null; city: string | null }): string {
  if (f.kind === "company") return f.company!;
  if (f.kind === "role") return familyLabel(f.role_family!);
  return `${familyLabel(f.role_family!)} in ${f.city}`;
}
export function followHref(f: { kind: string; company: string | null; role_family: string | null; city: string | null }): string {
  if (f.kind === "company") return `/companies/${slugify(f.company!)}`;
  if (f.kind === "role") return `/roles/${slugify(f.role_family!)}`;
  return `/roles/${slugify(f.role_family!)}/city/${slugify(f.city!)}`;
}

function match(q: any, t: FollowTarget) {
  const c = cols(t);
  q = q.eq("kind", c.kind);
  for (const k of ["company", "role_family", "city"] as const) q = c[k] == null ? q.is(k, null) : q.eq(k, c[k]);
  return q;
}

export async function isFollowing(sb: SupabaseClient, userId: string, t: FollowTarget): Promise<boolean> {
  const { data } = await match(sb.from("follows").select("id").eq("user_id", userId), t).limit(1);
  return !!data?.length;
}

export async function follow(sb: SupabaseClient, user: User, t: FollowTarget): Promise<{ ok: boolean; optInSent: boolean }> {
  if (!(await isFollowing(sb, user.id, t))) {
    const { error } = await sb.from("follows").insert({ user_id: user.id, ...cols(t) });
    if (error && !/duplicate/i.test(error.message)) { console.error("[alerts] follow:", error.message); return { ok: false, optInSent: false }; }
  }
  return { ok: true, optInSent: await ensureOptIn(user) };
}

export async function unfollow(sb: SupabaseClient, userId: string, t: FollowTarget): Promise<boolean> {
  const { error } = await match(sb.from("follows").delete().eq("user_id", userId), t);
  if (error) console.error("[alerts] unfollow:", error.message);
  return !error;
}

export async function listFollows(sb: SupabaseClient, userId: string): Promise<FollowRow[]> {
  const { data } = await sb.from("follows").select("id,kind,company,role_family,city,created_at").eq("user_id", userId).order("created_at", { ascending: false });
  return (data as FollowRow[]) || [];
}

export interface AlertStatus { state: "none" | "pending" | "confirmed" | "unsubscribed" }
export async function alertStatus(userId: string): Promise<AlertStatus> {
  const admin = getServiceClient();
  if (!admin) return { state: "none" };
  const { data } = await admin.from("alert_prefs").select("confirmed_at,unsubscribed_at").eq("user_id", userId).maybeSingle();
  if (!data) return { state: "none" };
  if (data.unsubscribed_at) return { state: "unsubscribed" };
  return { state: data.confirmed_at ? "confirmed" : "pending" };
}

/**
 * Double opt-in. The first follow creates the preference row and emails a
 * confirmation link; nothing is ever sent before it is clicked. An
 * unsubscribed or still-pending address is re-asked at most once a day, only
 * when they follow something new or press "Send the link again".
 */
const asked = new Map<string, number>();
export async function ensureOptIn(user: User, force = false): Promise<boolean> {
  const admin = getServiceClient();
  if (!admin || !user.email) return false;
  const { data: row } = await admin.from("alert_prefs").select("confirm_token,confirmed_at,unsubscribed_at,created_at").eq("user_id", user.id).maybeSingle();
  if (row?.confirmed_at && !row.unsubscribed_at) return false;
  const last = asked.get(user.id) ?? (row ? Date.parse(row.created_at) : 0);
  if (row && !force && Date.now() - last < 864e5) return false;
  let token = row?.confirm_token as string | undefined;
  if (!row) {
    const ins = await admin.from("alert_prefs").insert({ user_id: user.id, email: user.email }).select("confirm_token").single();
    if (ins.error) { console.error("[alerts] prefs:", ins.error.message); return false; }
    token = ins.data.confirm_token;
  } else {
    // A resubscribe needs a fresh confirmation, and clears the old opt-out.
    const up = await admin.from("alert_prefs").update({ email: user.email, confirm_token: crypto.randomUUID(), confirmed_at: null, unsubscribed_at: null }).eq("user_id", user.id).select("confirm_token").single();
    if (up.error) return false;
    token = up.data.confirm_token;
  }
  asked.set(user.id, Date.now());
  const mail = alertsConfirmEmail(`${SITE_URL}/alerts/confirm?token=${token}`);
  await sendEmail(user.email, mail.subject, mail.html, mail.text);
  return true;
}
