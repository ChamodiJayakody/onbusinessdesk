import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // Docker-friendly: runs on Fly.io, Railway, Render or a VPS
  transpilePackages: ["@obd/domain", "@obd/db", "@obd/application"],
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
