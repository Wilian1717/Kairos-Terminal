import type { NextConfig } from "next";

// Why no cacheComponents / partialPrefetching: every page is behind the login
// and reads the session, and the Content-Security-Policy uses a fresh nonce on
// each request (src/lib/supabase/proxy.ts). Nonces need per-request rendering,
// and the Next.js docs say Partial Prerendering does not work with them.

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Pages Kairos opens can't reach back into this tab; Kairos has no login popups to break
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Coin icons are plain drawings: even if one held a script, it could never run
        source: "/coins/:file*",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline'; sandbox" },
          { key: "Cache-Control", value: "public, max-age=604800" },
        ],
      },
    ];
  },
  // Old addresses from before "Kairos trades" and "My practice" were split
  async redirects() {
    return [
      { source: "/paper", destination: "/practice", permanent: false },
      { source: "/paper/new", destination: "/practice/new", permanent: false },
      { source: "/performance", destination: "/kairos", permanent: false },
    ];
  },
};

export default nextConfig;
