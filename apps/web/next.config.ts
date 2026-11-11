import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // Docker-friendly: runs on Railway, Render, Fly.io or a VPS
  transpilePackages: ["@obd/domain"],
  cacheComponents: true,
  partialPrefetching: true,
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
