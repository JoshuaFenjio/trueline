import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getServiceClient } from "./admin";
import { sendEmail } from "./email";
import { signInEmail } from "./emailTemplates";
import { SITE_URL } from "./site";

// Accounts: Supabase Auth, email magic link, no passwords.
//
// We mint the link ourselves (admin generateLink -> hashed token) and send it
// through our own Resend sender, then /auth/confirm verifies the token and
// sets the session cookies. So there is no Supabase SMTP or redirect-URL
// configuration to keep in step with the site, and the email is on-brand.

const URL = process.env.SUPABASE_URL!;
const ANON = process.env.SUPABASE_ANON_KEY!;
export const authConfigured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_KEY);

/** Supabase client acting AS the signed-in visitor (RLS applies). */
export function authClient(): SupabaseClient {
  const store = cookies();
  return createServerClient(URL, ANON, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        // Server Components can't set cookies; middleware refreshes them there.
        try { for (const { name, value, options } of list) store.set(name, value, options); } catch { /* read-only context */ }
      },
    },
  });
}

export async function currentUser(): Promise<User | null> {
  if (!authConfigured) return null;
  const { data } = await authClient().auth.getUser();
  return data.user ?? null;
}

/** Only same-site paths, never "//evil.com" or absolute URLs. */
export function safeNext(next: string | null | undefined, fallback = "/account"): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

// Per-address throttle (per warm instance): at most 3 links per 15 minutes.
const recent = new Map<string, number[]>();
function throttled(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (recent.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) { recent.set(key, hits); return true; }
  hits.push(now); recent.set(key, hits);
  return false;
}

/**
 * Email a one-time sign-in link. Creates the account on first use. Returns
 * "sent", "throttled" or "error"; the page says the same thing whether or not
 * the address already had an account.
 */
export async function sendMagicLink(email: string, next: string, ip: string): Promise<"sent" | "throttled" | "error"> {
  const addr = email.trim().toLowerCase();
  if (!EMAIL_RE.test(addr)) return "error";
  if (throttled("e:" + addr, 3, 15 * 60_000) || throttled("ip:" + ip, 10, 15 * 60_000)) return "throttled";
  const admin = getServiceClient();
  if (!admin) return "error";
  let { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: addr });
  if (error && /not found|no user/i.test(error.message)) {
    const created = await admin.auth.admin.createUser({ email: addr, email_confirm: false });
    if (created.error) { console.error("[auth] createUser:", created.error.message); return "error"; }
    ({ data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: addr }));
  }
  const token = data?.properties?.hashed_token;
  if (error || !token) { console.error("[auth] generateLink:", error?.message); return "error"; }
  // A brand-new address gets a "signup" token, a returning one "magiclink";
  // the confirm step must verify with the type the token was minted for.
  const vtype = data?.properties?.verification_type || "magiclink";
  const link = `${SITE_URL}/auth/confirm?token_hash=${encodeURIComponent(token)}&type=${encodeURIComponent(vtype)}&next=${encodeURIComponent(safeNext(next))}`;
  const mail = signInEmail(link);
  const ok = await sendEmail(addr, mail.subject, mail.html, mail.text);
  return ok || !process.env.RESEND_API_KEY ? "sent" : "error";
}
