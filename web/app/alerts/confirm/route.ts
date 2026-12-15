import { NextResponse, type NextRequest } from "next/server";
import { getServiceClient } from "@/lib/admin";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f-]{36}$/i;

// Double opt-in: the link in the confirmation email.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  const admin = getServiceClient();
  let ok = false;
  if (admin && UUID.test(token)) {
    const { data } = await admin.from("alert_prefs")
      .update({ confirmed_at: new Date().toISOString(), unsubscribed_at: null })
      .eq("confirm_token", token).select("user_id");
    ok = !!data?.length;
  }
  return NextResponse.redirect(new URL(ok ? "/account?alerts=confirmed#alerts" : "/alerts/unsubscribe?state=badlink", req.nextUrl.origin));
}
