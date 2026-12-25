/** @type {import('next').NextConfig} */
const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

const nextConfig = {
  reactStrictMode: true,
  // API traffic is proxied by app/api/[...path]/route.ts, which forwards to
  // API_BASE_URL with the backend's own origin. No rewrite here: a rewrite drops
  // the trailing slash and cannot normalise the Origin header for CSRF.
};
export default nextConfig;
