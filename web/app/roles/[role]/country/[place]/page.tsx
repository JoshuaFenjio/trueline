import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRolePlaceHub, resolveRolePlace, getLastRefreshed } from "@/lib/data";
import { RolePlaceView, rolePlaceMetadata } from "@/components/RolePlaceView";

export const revalidate = 3600;
export const dynamicParams = true;
// Nothing pre-built; each page renders on its first visit and is then served
// from the ISR cache for the hour. Without this, Next 14 rendered these routes
// on EVERY request (2-3 s per click).
export async function generateStaticParams() { return []; }

type P = { params: { role: string; place: string } };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const hit = await resolveRolePlace(params.role, "country", params.place);
  if (!hit) return { title: "Page not found" };
  return rolePlaceMetadata(await getRolePlaceHub(hit.role, "country", hit.place));
}

export default async function Page({ params }: P) {
  const hit = await resolveRolePlace(params.role, "country", params.place);
  if (!hit) notFound();
  const [hub, refreshed] = await Promise.all([getRolePlaceHub(hit.role, "country", hit.place), getLastRefreshed()]);
  return <RolePlaceView hub={hub} refreshed={refreshed} />;
}
