import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
