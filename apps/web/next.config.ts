import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

const rootEnvFile = resolve(__dirname, "../../.env.local");
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

const nextConfig: NextConfig = {
  outputFileTracingRoot: resolve(__dirname, "../.."),
  outputFileTracingIncludes: Object.fromEntries(
    ["/", "/vista", "/atlas", "/api/publico/ocds", "/api/agente/*"].map(
      (ruta) => [ruta, ["./public/datos/sismo/*.json"]],
    ),
  ),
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
