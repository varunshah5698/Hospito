import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // shortcut: dev-only validation worker crashes on ConvexAuth's dynamic client import (vercel/next.js#98393), re-enable once Next fixes it
  experimental: { devValidationWorker: false },
  devIndicators: { position: "bottom-right" },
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
