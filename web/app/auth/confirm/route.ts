import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { authClient, safeNext } from "@/lib/auth";

export const dynamic = "force-dynamic";

// The magic link lands here: verify the one-time token, set the session
// cookies, continue to where the visitor was going.
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const token_hash = q.get("token_hash");
  const t = q.get("type");
  const type = (t === "signup" || t === "magiclink" || t === "email" ? t : "magiclink") as EmailOtpType;
  const next = safeNext(q.get("next"));
  if (token_hash) {
    const { error } = await authClient().auth.verifyOtp({ token_hash, type });
    if (!error) return NextResponse.redirect(new URL(next, req.nextUrl.origin));
    console.warn("[auth] verifyOtp:", error.message);
  }
  return NextResponse.redirect(new URL(`/signin?error=link&next=${encodeURIComponent(next)}`, req.nextUrl.origin));
}
