import { NextResponse, type NextRequest } from "next/server";
import { authClient } from "@/lib/auth";
import { parseTarget, isFollowing, follow, unfollow } from "@/lib/alerts";

export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

async function who() {
  const sb = authClient();
  const { data } = await sb.auth.getUser();
  return { sb, user: data.user };
}

// GET ?kind=company&company=Wise -> { signedIn, following }
export async function GET(req: NextRequest) {
  const t = parseTarget(Object.fromEntries(req.nextUrl.searchParams));
  const { sb, user } = await who();
  if (!user) return NextResponse.json({ signedIn: false, following: false }, { headers: H });
  if (!t) return NextResponse.json({ error: "bad target" }, { status: 400, headers: H });
  return NextResponse.json({ signedIn: true, following: await isFollowing(sb, user.id, t) }, { headers: H });
}

// POST { kind, company|role|city, action: "follow" | "unfollow" }
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const t = parseTarget(body);
  const { sb, user } = await who();
  if (!user) return NextResponse.json({ error: "sign in first" }, { status: 401, headers: H });
  if (!t) return NextResponse.json({ error: "bad target" }, { status: 400, headers: H });
  if (body.action === "unfollow") {
    const ok = await unfollow(sb, user.id, t);
    return NextResponse.json({ following: !ok }, { status: ok ? 200 : 500, headers: H });
  }
  const r = await follow(sb, user, t);
  return NextResponse.json({ following: r.ok, optInSent: r.optInSent }, { status: r.ok ? 200 : 500, headers: H });
}
