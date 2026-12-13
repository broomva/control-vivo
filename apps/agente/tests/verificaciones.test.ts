import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { manejarInicioTurno } from "../agent/lib/limites";
import { herramientaPermitidaParaAlcance } from "../agent/lib/permisos-sesion";
import { crearEstadoInicial } from "../agent/lib/simulacion";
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

type Nota = { resumen: string; referencias: string[] };
async function correrRonda({
  cupo = 100,
  maximo,
  error,
  previa,
  cambio = false,
  sinCandidatos = false,
  activo = true,
}: {
  cupo?: number;
  maximo?: string;
  error?: "seleccion" | "consulta" | "429";
  previa?: Nota;
  cambio?: boolean;
  sinCandidatos?: boolean;
  activo?: boolean;
} = {}) {
  const solicitudes: {
    ruta: string;
    mode?: string;
    payload?: Nota;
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
        alertas: cambio
          ? [
              {
                id: randomUUID(),
                codigo: "CUPO_EXCEDIDO",
                creadoEn: "2026-12-13T12:00:00Z",
              },
            ]
          : [],
        ultimaNotaAgente: previa
          ? {
              ...previa,
              eventoId: randomUUID(),
              creadoEn: "2026-12-13T11:50:00Z",
            }
          : null,
        consultadoEn: new Date().toISOString(),
      });
    if (
      (ruta.endsWith("/ronda") && error === "seleccion") ||
      (ruta.endsWith("/agente.verificar") && error === "consulta")
    )
      return Response.json({}, { status: 503 });
    if (ruta.endsWith("/ronda"))
      return Response.json({
        candidatos: sinCandidatos ? [] : candidatos,
        cupos: { rues: cupo },
        activo,
      });
    if (ruta.endsWith("/agente.verificar"))
      return Response.json({
        datos: {
          proveedorId: body.payload.proveedorId,
          comprobante: {
            fuente: "rues",
            origen: "croma",
            estado: error === "429" ? "no_disponible" : "encontrado",
            motivo: error === "429" ? "HTTP_429" : undefined,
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
  if (notas.length) {
    expect(notas.map((n) => n.mode)).toEqual(["simulate", "commit"]);
    expect(notas[0].payload).toEqual(notas[1].payload);
  }
  return {
    nota: notas[1]?.payload,
    candidatos,
    consultas: solicitudes.filter((s) => s.ruta.endsWith("/agente.verificar")),
  };
}

test("ronda sin cambios verifica los dos primeros y confirma una nota con evidencia", async () => {
  const { nota, candidatos, consultas } = await correrRonda();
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
  expect((await correrRonda({ maximo: "1" })).consultas).toHaveLength(1);
  expect((await correrRonda({ cupo: 6 })).consultas).toHaveLength(1);
  expect(
    (await correrRonda({ maximo: "3", error: "429" })).consultas,
  ).toHaveLength(1);
});

test("sin cambios ni consultas no simula ni registra una nota", async () => {
  for (const opcion of [
    { maximo: "0" },
    { cupo: 5 },
    { sinCandidatos: true },
    { activo: false },
  ]) {
    const quieta = await correrRonda(opcion);
    expect(quieta.consultas).toHaveLength(0);
    expect(quieta.nota).toBeUndefined();
    const nueva = await correrRonda({ ...opcion, cambio: true });
    expect(nueva.nota?.resumen).toContain("Alertas nuevas: 1");
  }
});

test("un error se comunica una vez, sin silenciar fallos distintos, cambios ni nuevos resultados", async () => {
  for (const error of ["seleccion", "consulta", "429"] as const) {
    const { nota: previa } = await correrRonda({ error });
    expect(previa).toBeDefined();
    expect((await correrRonda({ error, previa })).nota).toBeUndefined();
    expect(
      (await correrRonda({ error, previa, cambio: true })).nota,
    ).toBeDefined();
    expect(
      (
        await correrRonda({
          error: error === "seleccion" ? "consulta" : "seleccion",
          previa,
        })
      ).nota,
    ).toBeDefined();
    expect((await correrRonda({ previa })).nota?.resumen).toContain(
      "Verificaciones: 2",
    );
  }
});
