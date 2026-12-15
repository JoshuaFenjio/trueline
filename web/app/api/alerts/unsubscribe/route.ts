import { NextResponse, type NextRequest } from "next/server";
import { getServiceClient } from "@/lib/admin";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f-]{36}$/i;

async function unsubscribeToken(token: string): Promise<boolean> {
  const admin = getServiceClient();
  if (!admin || !UUID.test(token)) return false;
  const { data } = await admin.from("alert_prefs").update({ unsubscribed_at: new Date().toISOString() }).eq("unsubscribe_token", token).select("user_id");
  return !!data?.length;
}

// One-click unsubscribe. Mail clients POST here directly (RFC 8058,
// List-Unsubscribe-Post) with the token in the query; the button on
// /alerts/unsubscribe posts the same token as a form field.
export async function POST(req: NextRequest) {
  let token = req.nextUrl.searchParams.get("token") || "";
  if (!token) {
    const form = await req.formData().catch(() => null);
    token = String(form?.get("token") || "");
  }
  const ok = await unsubscribeToken(token);
  if (req.headers.get("content-type")?.includes("application/x-www-form-urlencoded") && !req.nextUrl.searchParams.get("token")) {
    return NextResponse.redirect(new URL(`/alerts/unsubscribe?state=${ok ? "done" : "badlink"}`, req.nextUrl.origin), { status: 303 });
  }
  return new NextResponse(ok ? "Unsubscribed" : "Unknown link", { status: ok ? 200 : 404 });
}
