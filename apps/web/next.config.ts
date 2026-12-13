import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: { "/atlas": ["./public/datos/sismo/*.json"] },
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
