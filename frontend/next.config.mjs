/** @type {import('next').NextConfig} */
const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    // The browser only ever talks to this origin, so the Django session cookie
    // stays first-party and no CORS configuration is needed.
    return [{ source: "/api/:path*", destination: `${API_BASE}/api/:path*` }];
  },
};
export default nextConfig;
