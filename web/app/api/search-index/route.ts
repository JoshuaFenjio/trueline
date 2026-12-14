import { NextResponse } from "next/server";
import { getSearchIndex } from "@/lib/searchIndex";
import { isConfigured } from "@/lib/data";

export const revalidate = 3600;

export async function GET() {
  const idx = isConfigured ? await getSearchIndex() : { roles: [], cities: [], companies: [], countries: [] };
  return NextResponse.json(idx, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
}
