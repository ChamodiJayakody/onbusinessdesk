import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output is for hosts that run the server themselves (Docker, Fly.io, a VPS).
  // Netlify builds its own functions from the normal output, so it is off there.
  ...(process.env.NETLIFY ? {} : { output: "standalone" as const }),
  transpilePackages: ["@obd/domain", "@obd/db", "@obd/application"],
  experimental: {
    // file uploads go through a server action: 4 MB per file (packages/domain/src/files.ts, kept under
    // Netlify's roughly 6 MB request limit) plus room for the form's own bytes. proxy.ts buffers
    // request bodies, so it needs the same.
    serverActions: { bodySizeLimit: "5mb" },
    proxyClientMaxBodySize: "5mb",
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
