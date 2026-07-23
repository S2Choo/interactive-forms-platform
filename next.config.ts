import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const noIndexHeader = { key: "X-Robots-Tag", value: "noindex, nofollow" };

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // Never let search engines index submission views, admin, or dashboards
      { source: "/s/:path*", headers: [noIndexHeader] },
      { source: "/admin/:path*", headers: [noIndexHeader] },
      { source: "/dashboard/:path*", headers: [noIndexHeader] },
      { source: "/login", headers: [noIndexHeader] },
    ];
  },
};

export default nextConfig;
