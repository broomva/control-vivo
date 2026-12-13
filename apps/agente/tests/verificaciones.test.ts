import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { herramientaPermitidaParaAlcance } from "../agent/lib/permisos-sesion";
import { verificarProveedor } from "../agent/lib/verificaciones";

test("solo funcionario o ronda recibe las herramientas de verificación", () => {
  for (const h of ["leer_verificaciones", "verificar_proveedor"] as const) {
    expect(herramientaPermitidaParaAlcance(h, "whatsapp_publico", true)).toBe(
      false,
    );
    expect(herramientaPermitidaParaAlcance(h, "denegado")).toBe(false);
    expect(herramientaPermitidaParaAlcance(h, "interno")).toBe(false);
    expect(herramientaPermitidaParaAlcance(h, "whatsapp_funcionario")).toBe(
      true,
    );
    expect(herramientaPermitidaParaAlcance(h, "interno", true)).toBe(true);
  }
});

test("el cliente envía id y fuente por la ruta del servicio", async () => {
  const payload = { proveedorId: randomUUID(), fuente: "rues" as const };
  const llamadas: unknown[] = [];
  await verificarProveedor(payload, {
    env: { CONTROL_VIVO_AGENTE_TOKEN: randomUUID() },
    fetchImpl: (async (url, init) => {
      llamadas.push([String(url), JSON.parse(String(init?.body)).payload]);
      return Response.json({ ok: true });
    }) as typeof fetch,
  });
  expect(llamadas).toEqual([
    ["http://127.0.0.1:3000/api/actions/agente.verificar", payload],
  ]);
});

import { manejarInicioTurno } from "../agent/lib/limites";
import { crearEstadoInicial } from "../agent/lib/simulacion";

async function correrRonda(cupo: number, maximo?: string, agotada = false) {
  const solicitudes: {
    ruta: string;
    mode?: string;
    payload?: { resumen: string; referencias: string[] };
  }[] = [];
  const candidatos = [1, 2, 3].map(() => ({
    proveedorId: randomUUID(),
    alertaId: randomUUID(),
  }));
  const fetchImpl = (async (input, init) => {
    const ruta = new URL(String(input)).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    solicitudes.push({ ruta, ...body });
    if (ruta.endsWith("/tablero")) return Response.json({ rubros: [] });
    if (ruta.endsWith("/alertas"))
      return Response.json({
        alertas: [],
        ultimaNotaAgente: null,
        consultadoEn: new Date().toISOString(),
      });
    if (ruta.endsWith("/ronda"))
      return Response.json({ candidatos, cupos: { rues: cupo }, activo: true });
    if (ruta.endsWith("/agente.verificar"))
      return Response.json({
        datos: {
          proveedorId: body.payload.proveedorId,
          comprobante: {
            fuente: "rues",
            origen: "croma",
            estado: agotada ? "no_disponible" : "encontrado",
            motivo: agotada ? "HTTP_429" : undefined,
            solicitadoEn: "2026-12-13T12:00:00Z",
            matriculaActiva: true,
          },
        },
      });
    if (ruta.endsWith("/agente.nota"))
      return Response.json({ ok: true, decision: "permitido" });
    throw new Error("Destino inesperado");
  }) as typeof fetch;
  let estado = crearEstadoInicial();
  const resultado = await manejarInicioTurno({
    schedule: { definition: "ronda-control" },
    actualizarEstado: (fn) => {
      estado = fn(estado);
    },
    control: { end() {}, cancel() {} },
    http: {
      env: {
        CONTROL_VIVO_AGENTE_TOKEN: randomUUID(),
        CONTROL_VIVO_RONDA_MAX_VERIFICACIONES: maximo,
      },
      fetchImpl,
    },
  });
  expect(resultado.llamaraAlModelo).toBe(false);
  expect(
    solicitudes.every(
      (s) => s.ruta.startsWith("/api/") && !s.ruta.includes("envio"),
    ),
  ).toBe(true);
  const notas = solicitudes.filter((s) => s.ruta.endsWith("/agente.nota"));
  expect(notas.map((n) => n.mode)).toEqual(["simulate", "commit"]);
  expect(notas[0].payload).toEqual(notas[1].payload);
  return {
    nota: notas[1].payload,
    candidatos,
    consultas: solicitudes.filter((s) => s.ruta.endsWith("/agente.verificar")),
  };
}

test("ronda sin cambios verifica los dos primeros y confirma una nota con evidencia", async () => {
  const { nota, candidatos, consultas } = await correrRonda(100);
  expect(consultas).toHaveLength(2);
  for (const c of candidatos.slice(0, 2)) {
    expect(nota?.referencias).toContain(`proveedor:${c.proveedorId}`);
    expect(nota?.referencias).toContain(`alerta:${c.alertaId}`);
  }
  expect(nota?.resumen).toContain("RUES");
  expect(nota?.resumen).toContain("2026-12-13");
  expect(nota?.resumen.length).toBeLessThanOrEqual(500);
});
test("la ronda respeta K, la reserva y el 429 aun sin novedades", async () => {
  expect((await correrRonda(100, "1")).consultas).toHaveLength(1);
  expect((await correrRonda(100, "0")).consultas).toHaveLength(0);
  expect((await correrRonda(5)).consultas).toHaveLength(0);
  expect((await correrRonda(6)).consultas).toHaveLength(1);
  expect((await correrRonda(100, "3", true)).consultas).toHaveLength(1);
});
