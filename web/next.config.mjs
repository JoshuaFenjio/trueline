/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // NEXT_DIST_DIR lets a local production build sit beside a running `next dev`
  // (which owns .next) without the two overwriting each other.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
