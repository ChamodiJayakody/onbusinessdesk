import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // Docker-friendly: runs on Fly.io, Railway, Render or a VPS
  transpilePackages: ["@obd/domain", "@obd/db", "@obd/application"],
  experimental: {
    // file uploads go through a server action: 10 MB per file (packages/domain/src/files.ts)
    // plus room for the form's own bytes. proxy.ts buffers request bodies, so it needs the same.
    serverActions: { bodySizeLimit: "11mb" },
    proxyClientMaxBodySize: "11mb",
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
