import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Export libraries run only in route handlers; keep them as plain Node requires instead of bundling
  // (jspdf has optional browser-only dependencies that should not be pulled into the server bundle).
  serverExternalPackages: ["jspdf", "jspdf-autotable"],
  // The service worker must never be served stale (PWA guide).
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  images: {
    // Public files from the Supabase "gallery" bucket (project ibyqontlvrbywzqczbyd).
    remotePatterns: [
      {
        protocol: "https",
        hostname: "ibyqontlvrbywzqczbyd.supabase.co",
        pathname: "/storage/v1/object/public/gallery/**",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
