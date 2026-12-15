import { DetailSkeleton } from "@/components/Skeleton";

// Fallback for any route without its own loading.tsx. Shown the instant a link
// is clicked; also lets <Link> prefetch dynamic routes up to this boundary.
export default function Loading() {
  return <DetailSkeleton />;
}
