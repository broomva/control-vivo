import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

const rootEnvFile = resolve(__dirname, "../../.env.local");
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

export function construirPoliticaCsp(entorno = process.env.NODE_ENV): string {
  const scriptSrc =
    entorno === "development"
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : "script-src 'self' 'unsafe-inline'";

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function cabecerasSeguridad(entorno = process.env.NODE_ENV) {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Content-Security-Policy", value: construirPoliticaCsp(entorno) },
  ];
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: cabecerasSeguridad(),
      },
    ];
  },
};

export default nextConfig;
