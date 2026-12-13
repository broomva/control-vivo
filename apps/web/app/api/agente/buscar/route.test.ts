import { afterEach, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { sesionDesdeCabeceras } from "@/lib/sesion";
import { usarResolvedorSesionEnPruebas } from "../../lecturas/compartido";
import { POST } from "./route";

afterEach(() => usarResolvedorSesionEnPruebas());

test("autentica antes de consultar Firecrawl, valida entrada y falla cerrado sin configuración", async () => {
  const token = randomUUID();
  const entorno = {
    NODE_ENV: "test",
    CONTROL_VIVO_AGENTE_TOKEN: token,
    CONTROL_VIVO_AGENTE_WORKSPACE: randomUUID(),
  };
  usarResolvedorSesionEnPruebas((req) =>
    sesionDesdeCabeceras(req.headers, async () => null, entorno),
  );
  const red = spyOn(globalThis, "fetch").mockRejectedValue(
    new Error("red inesperada"),
  );
  const previa = process.env.FIRECRAWL_API_KEY;
  delete process.env.FIRECRAWL_API_KEY;
  const peticion = (input: unknown, autorizado = true) =>
    new Request("https://control.example/api/agente/buscar", {
      method: "POST",
      headers: autorizado ? { authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(input),
    });
  try {
    const sinToken = await POST(peticion({ consulta: "cemento" }, false));
    expect(sinToken.status).toBe(401);
    for (const input of [
      { consulta: "ab" },
      { consulta: "a".repeat(201) },
      { consulta: "agua", url: "https://agua.example" },
    ])
      expect((await POST(peticion(input))).status).toBe(400);
    const respuesta = await POST(peticion({ consulta: "cemento" }));
    expect(respuesta.status).toBe(503);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
    expect((await respuesta.json()).error.codigo).toBe(
      "BUSQUEDA_NO_CONFIGURADA",
    );
    expect(red).not.toHaveBeenCalled();
    process.env.FIRECRAWL_API_KEY = randomUUID();
    for (const consulta of [
      "precio AGU-01",
      "norma NSR-10 vivienda",
      "precio @municipio",
      "cotización de ana@example.org",
      "https://ejemplo.org",
      "ver ejemplo.org",
      "NIT 900.123.456-7",
      "precio 12-3,45",
      "NIT 900 123 456 7",
      "cédula 12345678",
      "+57 300 123 45 67",
      "Bearer " + randomUUID(),
    ]) {
      const rechazo = await POST(peticion({ consulta }));
      expect(rechazo.status).toBe(400);
      expect((await rechazo.json()).error.codigo).toBe("CONSULTA_INVALIDA");
      expect(red).not.toHaveBeenCalled();
    }
    for (const consulta of [
      "precio cemento gris 50 kg",
      "teja de zinc calibre 34",
      "precio cemento gris Bogotá",
    ]) {
      red.mockResolvedValueOnce(
        Response.json({ success: true, data: { web: [] } }),
      );
      expect((await POST(peticion({ consulta }))).status).toBe(200);
    }
    expect(red).toHaveBeenCalledTimes(3);
    red.mockResolvedValue(
      new Response("detalle del proveedor", { status: 429 }),
    );
    const limitada = await POST(peticion({ consulta: "transporte" }));
    expect(limitada.status).toBe(429);
    expect(await limitada.json()).toEqual({
      error: { codigo: "BUSQUEDA_LIMITE", mensaje: "Búsqueda no disponible." },
    });
  } finally {
    delete process.env.FIRECRAWL_API_KEY;
    if (previa !== undefined) process.env.FIRECRAWL_API_KEY = previa;
    red.mockRestore();
  }
});
