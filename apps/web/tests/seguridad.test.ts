import { describe, expect, test } from "bun:test";
import nextConfig, {
  cabecerasSeguridad,
  construirPoliticaCsp,
} from "../next.config";

describe("cabeceras de seguridad en next.config.ts", () => {
  test("desactiva la cabecera X-Powered-By", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  test("aplica las cabeceras de seguridad a todas las rutas", async () => {
    expect(typeof nextConfig.headers).toBe("function");
    const reglas = await nextConfig.headers?.();
    expect(reglas).toBeDefined();
    const global = reglas?.find((r) => r.source === "/(.*)");
    expect(global).toBeDefined();

    const mapa = new Map(
      global?.headers.map((h) => [h.key.toLowerCase(), h.value]),
    );
    expect(mapa.get("x-content-type-options")).toBe("nosniff");
    expect(mapa.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(mapa.get("x-frame-options")).toBe("DENY");

    const csp = mapa.get("content-security-policy");
    expect(csp).toBeDefined();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("font-src 'self' data:");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  test("en producción no habilita unsafe-eval en script-src", () => {
    const cspProd = construirPoliticaCsp("production");
    expect(cspProd).not.toContain("unsafe-eval");
    const cspDev = construirPoliticaCsp("development");
    expect(cspDev).toContain("unsafe-eval");
    expect(cabecerasSeguridad("production")).toHaveLength(4);
  });
});
