import { expect, test } from "bun:test";
import { createAnthropic } from "@ai-sdk/anthropic";
import { operarCompromisos } from "../agent/lib/compromisos";
import { investigar, retomar } from "../agent/lib/iniciativa";
import { construirAuthWhatsApp } from "../agent/lib/permisos-sesion";
import {
  type Almacen,
  conEspacio,
  recibirPersonal,
} from "../agent/lib/personal";
import { seleccionarAlertasMateriales } from "../agent/lib/proactivo";
import { operarTaller } from "../agent/lib/taller";
import { extraerResultadosHerramientasDeEntrega } from "../agent/lib/turno-herramientas";

const a = "a".repeat(64),
  b = "b".repeat(64);
const inicio = Date.UTC(2026, 11, 15, 13);
const hora = 3600000;
const fecha = (h: number) => new Date(inicio + h * hora).toISOString();
const workspaceId = crypto.randomUUID();
function auth(hash = a, rol = "auditor") {
  return construirAuthWhatsApp({
    destinatarioHash: hash,
    rol,
    workspaceId,
    alcance: "funcionario",
  });
}
function servicios() {
  const db = new Map<string, { contenido: string; etag: string }>();
  const almacen: Almacen = {
    async leer(k) {
      return db.get(k) ?? null;
    },
    async escribir(k, contenido, etag) {
      if (db.get(k)?.etag !== etag) throw Error("conflicto");
      db.set(k, { contenido, etag: crypto.randomUUID() });
    },
  };
  return {
    almacen,
    env: {
      CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
      CONTROL_VIVO_WA_FUNCIONARIOS: `${a}:auditor,${b}:auditor`,
      CONTROL_VIVO_INICIATIVA_TURNOS_DIA: "1",
    },
  };
}
const tarea = {
  accion: "crear",
  motivo: "Revisar entregas pendientes",
  tema: "entrega",
  disparador: "fecha",
  desde: fecha(1),
  vence: fecha(12),
  revisiones: 3,
  cadaMinutos: 60,
} as const;
async function preparar() {
  const s = servicios();
  await recibirPersonal(auth(), "/mesa iniciativa", "inicio", inicio, s);
  await conEspacio(
    auth(),
    async (e) => {
      expect(operarCompromisos(e, tarea, inicio).ok).toBe(true);
      expect(
        (
          await operarTaller(e.archivos, {
            accion: "guardar",
            ruta: "resumen.sh",
            contenido: "echo revisado > informe.txt",
          })
        ).ok,
      ).toBe(true);
    },
    s,
  );
  return s;
}
const materiales = seleccionarAlertasMateriales([
  {
    id: "alerta",
    codigo: "SIN_RECIBIDO",
    nivel: "bloqueo",
    creadoEn: fecha(0.5),
    mensaje: "Pendiente",
  },
]);
test("conversación, aprendizaje, reanudación, Bash privado, próxima fecha y presupuesto", async () => {
  const s = await preparar();
  for (let i = 1; i <= 3; i++) {
    const r = await recibirPersonal(
      auth(),
      "¿Hay entregas pendientes?",
      String(i),
      inicio + i,
      s,
    );
    expect(r.contexto.includes("seguimiento")).toBe(i === 3);
  }
  let llamadas = 0;
  const modelo = createAnthropic({
    apiKey: crypto.randomUUID(),
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      const id = JSON.parse(body.messages[0].content[0].text).revisiones[0].id;
      const paso = [
        {
          name: "taller",
          input: {
            accion: "bash",
            comando: "source resumen.sh",
            conservar: ["informe.txt"],
          },
        },
        { name: "volver", input: { id, fecha: fecha(4) } },
        { name: "decidir", input: { notificar: true } },
      ][llamadas++];
      return Response.json({
        id: "msg_local",
        type: "message",
        role: "assistant",
        model: body.model,
        content: paso
          ? [{ type: "tool_use", id: `tool_${llamadas}`, ...paso }]
          : [{ type: "text", text: "Listo" }],
        stop_reason: paso ? "tool_use" : "end_turn",
        usage: { input_tokens: 21, output_tokens: 10 },
      });
    },
  })("claude-sonnet-4-5");
  const ejecutar = (h: number) =>
    retomar(a, "auditor", materiales, inicio + h * hora, s, (...args) =>
      investigar(...args, modelo),
    );
  expect(await ejecutar(0)).toEqual([]);
  expect(llamadas).toBe(0);
  expect(await ejecutar(1)).toEqual(materiales);
  expect(llamadas).toBe(4);
  const e = await conEspacio(auth(), async (e) => e, s);
  expect(e.archivos["informe.txt"]).toBe("revisado\n");
  expect(e.compromisos[0].desde).toBe(fecha(4));
  expect(e.consumo?.finalizado).toBe(1);
  expect(await ejecutar(2)).toEqual([]);
  expect(await ejecutar(4)).toEqual([]);
  expect(llamadas).toBe(4);
  expect(await conEspacio(auth(b), async (e) => e.archivos, s)).toEqual({});
  s.env.CONTROL_VIVO_WA_FUNCIONARIOS = `${a}:receptor`;
  expect(
    await conEspacio(auth(a, "receptor"), async (e) => e.archivos, s),
  ).toEqual({});
  await expect(conEspacio(auth(), async (e) => e, s)).rejects.toThrow(
    "permiso",
  );
});
test("el CAS reserva una sola investigación y rechaza entrega tras cancelación concurrente", async () => {
  const s = await preparar();
  let veces = 0;
  const ejecutar = () =>
    retomar(a, "auditor", materiales, inicio + hora, s, async () => {
      veces++;
      await recibirPersonal(
        auth(),
        "/mesa reactivo",
        "cancelar",
        inicio + hora,
        s,
      );
      return true;
    });
  const resultados = await Promise.allSettled([ejecutar(), ejecutar()]);
  expect(veces).toBe(1);
  expect(
    resultados.every((r) => r.status === "rejected" || !r.value.length),
  ).toBe(true);
  expect(await conEspacio(auth(), async (e) => e.compromisos, s)).toEqual([]);
});
test("la evidencia para envío excluye archivos y compromisos privados", async () => {
  const salida = await extraerResultadosHerramientasDeEntrega({
    async *stream() {
      for (const name of ["taller", "compromisos"]) {
        yield {
          type: "call.requested",
          data: { callId: name, capability: { kind: "tool", name } },
        };
        yield {
          type: "call.settled",
          data: {
            callId: name,
            outcome: "completed",
            output: { contenido: "privado" },
          },
        };
      }
    },
  });
  expect(salida).toEqual([]);
});

test("el evento entre web y agente no lleva datos, expira y se liga a la entidad", async () => {
  const { senalDeMesa } = await import("../../web/lib/despertar-mesa");
  const { verificarCambio } = await import("../agent/channels/mesa");
  const env = {
    CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
    CONTROL_VIVO_AGENTE_TOKEN: crypto.randomUUID(),
    CONTROL_VIVO_MESA_URL: "https://mesa.example",
  };
  const req = senalDeMesa(workspaceId, env, inicio);
  if (!req) throw Error("Falta señal");
  expect(req.body).toBeNull();
  expect(verificarCambio(req, env, inicio)).toBe(true);
  expect(verificarCambio(req, env, inicio + 61000)).toBe(false);
  expect(
    verificarCambio(
      req,
      { ...env, CONTROL_VIVO_AGENTE_WORKSPACE: crypto.randomUUID() },
      inicio,
    ),
  ).toBe(false);
  expect(senalDeMesa(crypto.randomUUID(), env)).toBeNull();
  expect(
    senalDeMesa(workspaceId, {
      ...env,
      CONTROL_VIVO_MESA_URL: "http://localhost",
    }),
  ).toBeNull();
});

test("un contador corrupto no permite gastar y un origen inválido no interrumpe la acción", async () => {
  const { senalDeMesa } = await import("../../web/lib/despertar-mesa");
  expect(
    senalDeMesa(workspaceId, {
      CONTROL_VIVO_MESA_URL: "https://256.256.256.256",
      CONTROL_VIVO_AGENTE_TOKEN: crypto.randomUUID(),
      CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
    }),
  ).toBeNull();
  for (const turnos of [-1, 1.5, null, undefined]) {
    const s = await preparar();
    const leer = s.almacen.leer;
    s.almacen.leer = async (k) => {
      const r = await leer(k);
      if (!r) return null;
      const contenido = JSON.stringify({
        ...JSON.parse(r.contenido),
        consumo: { dia: "2026-12-15", turnos },
      });
      return { ...r, contenido };
    };
    let llamadas = 0;
    await expect(
      retomar(a, "auditor", materiales, inicio + hora, s, async () => {
        llamadas++;
        return true;
      }),
    ).rejects.toThrow("inválid");
    expect(llamadas).toBe(0);
  }
});

test("un compromiso sin disparador no se convierte en permiso para actuar antes de tiempo", async () => {
  const s = await preparar();
  const leer = s.almacen.leer;
  s.almacen.leer = async (k) => {
    const r = await leer(k);
    if (!r) return null;
    const e = JSON.parse(r.contenido);
    delete e.compromisos[0].disparador;
    return { ...r, contenido: JSON.stringify(e) };
  };
  await expect(
    retomar(
      a,
      "auditor",
      materiales,
      inicio + hora * 0.75,
      s,
      async () => true,
    ),
  ).rejects.toThrow("inválid");
});

test("la siguiente revisión recupera una alerta surgida después del inicio de lectura", async () => {
  const { ejecutarAvisosProactivos } = await import("../agent/lib/proactivo");
  const s = await preparar();
  await recibirPersonal(auth(), "/mesa delegado", "modo", inicio, s);
  const corte = inicio + hora;
  const nueva = {
    ...materiales[0].alerta,
    creadoEn: new Date(corte + 1000).toISOString(),
  };
  const revisar = (corteMs: number, alertasNuevas: (typeof nueva)[]) =>
    ejecutarAvisosProactivos({
      env: s.env,
      corteMs,
      ahoraMs: corteMs + 2000,
      alertasNuevas,
      retomarPersonal: (hash, rol, permitidas, marca) =>
        retomar(hash, rol, permitidas, marca, s),
    });
  await revisar(corte, []);
  await revisar(corte + hora, [nueva]);
  expect(
    await conEspacio(
      auth(),
      async (e) => e.compromisos[0].ultima?.coincidencias,
      s,
    ),
  ).toBe(1);
});
