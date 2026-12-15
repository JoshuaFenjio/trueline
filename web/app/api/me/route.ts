import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Who is signed in, for the nav's account menu (pages themselves are cached,
// so the menu asks from the browser). Email only, to its owner.
export async function GET() {
  const user = await currentUser();
  return NextResponse.json({ email: user?.email ?? null }, { headers: { "Cache-Control": "private, no-store" } });
}
