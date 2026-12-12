import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@control-vivo/ontology", "@control-vivo/kernel"],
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
