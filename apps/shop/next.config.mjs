/** @type {import('next').NextConfig} */
const API_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");

const nextConfig = {
  // The browser reaches the API through this site (/api/…): one connection to one
  // host and no CORS checks, which matters on slow, high-latency mobile data.
  async rewrites() {
    return API_URL ? [{ source: "/api/:path*", destination: `${API_URL}/:path*` }] : [];
  },
};

export default nextConfig;
