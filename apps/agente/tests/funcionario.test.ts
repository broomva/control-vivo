import { expect, test } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import type { Tablero } from "@control-vivo/ontology";
import { prepararEnvioConversacionalAgente } from "../../web/lib/agente-envio";
import { sesionDesdeCabeceras } from "../../web/lib/sesion";
import { leerLectura } from "../agent/lib/cliente";
import {
  construirAuthWhatsApp,
  construirClaveSesionWhatsApp,
  resolverAlcanceSesion,
} from "../agent/lib/permisos-sesion";
import { extraerResultadosHerramientasDeEntrega } from "../agent/lib/turno-herramientas";
import {
  espacioOperativoConfigurado,
  resolverRolWhatsApp,
} from "../agent/lib/whatsapp";
import leerTablero from "../agent/tools/leer_tablero";
import verificar from "../agent/tools/verificar_proveedor";

test("turno de auditor por WhatsApp: token de servicio, tablero operativo, evidencia y guarda", async () => {
  const destinatarioHash = randomBytes(32).toString("hex");
  const env = {
    CONTROL_VIVO_AGENTE_TOKEN: randomUUID(),
    CONTROL_VIVO_AGENTE_WORKSPACE: randomUUID(),
    CONTROL_VIVO_WA_FUNCIONARIOS: `${destinatarioHash}:auditor`,
  };
  const workspaceId = espacioOperativoConfigurado(env) as string;
  const identidad = {
    destinatarioHash,
    ...resolverRolWhatsApp(destinatarioHash, env),
    workspaceId,
  };
  const auth = construirAuthWhatsApp(identidad);
  expect(resolverAlcanceSesion(auth)).toBe("whatsapp_funcionario");
  expect(construirClaveSesionWhatsApp(identidad)).not.toBe(
    construirClaveSesionWhatsApp({ ...identidad, workspaceId: randomUUID() }),
  );
  for (const herramienta of [leerTablero, verificar]) {
    const resolver = Reflect.get(herramienta, Symbol.for("eve.dynamic"));
    expect(
      await resolver({ session: { auth: { current: auth } } }),
    ).toBeTruthy();
    const publico = construirAuthWhatsApp({
      ...identidad,
      alcance: "publico",
      rol: "publico",
    });
    expect(
      await resolver({ session: { auth: { current: publico } } }),
    ).toBeNull();
  }
  const tablero: Tablero = {
    workspaceId,
    nombre: "Reconstrucción",
    perfil: "fondo_milagro",
    totalComprometidoCop: "76200000000",
    facturadoCop: "2175000000",
    facturadoEnRevisionCop: "85000000",
    alertasAbiertas: 37,
    actualizadoEn: new Date().toISOString(),
    rubros: [
      {
        rubroId: randomUUID(),
        nombre: "Agua",
        codigo: "AGU-01",
        frente: "Atención",
        esReserva: false,
        topeBps: 1000,
        topeCop: "7620000000",
        apartadaCop: "500000000",
        contratadaCop: "1000000000",
        pagadaCop: "2175000000",
        disponibleCop: "3945000000",
        sinRespaldoCop: "0",
        congelado: false,
      },
    ],
  };
  const salida = await leerLectura<Tablero>(
    "/api/lecturas/tablero",
    undefined,
    {
      env,
      fetchImpl: (async (_, init) => {
        const headers = new Headers(init?.headers);
        const sesion = await sesionDesdeCabeceras(
          headers,
          async () => null,
          env,
        );
        if (
          sesion?.workspaceId !== workspaceId ||
          sesion.usuario.rol !== "service_agent" ||
          headers.has("x-workspace-id")
        )
          return new Response(null, { status: 401 });
        return Response.json(tablero);
      }) as typeof fetch,
    },
  );
  expect(salida.datos?.workspaceId).toBe(workspaceId);
  const resultadosHerramientas = await extraerResultadosHerramientasDeEntrega({
    async *stream() {
      yield {
        type: "call.settled",
        data: { outcome: "completed", output: salida },
      };
    },
  });
  const tokenReclamo = randomUUID();
  const idProveedor = "wamid.turno.auditor";
  const resultado = await prepararEnvioConversacionalAgente(
    {
      leerMensaje: async () => ({
        id: randomUUID(),
        workspaceId,
        canal: "whatsapp",
        idProveedor,
        destinatarioHash,
        rol: identidad.rol,
        estado: "en_proceso",
        reclamadoPor: tokenReclamo,
        vigenteHasta: new Date(Date.now() + 60000),
        admiteCorreccion: true,
      }),
      leerClavesRubro: async () => new Set(),
      ejecutarAccion: async (s) => ({
        ok: true,
        actionId: s.actionId,
        mode: s.mode,
        decision: "permitido",
        datos: {},
        alertas: [],
        eventoId: randomUUID(),
        repetido: false,
      }),
    },
    {
      workspaceId,
      urlBase: "https://control-vivo.example",
      solicitud: {
        idProveedor,
        tokenReclamo,
        resultadosHerramientas,
        texto:
          "Hay 37 alertas abiertas. El total comprometido es de $ 76.200.000.000. Consulte https://control-vivo.example/mesa",
      },
    },
  );
  expect(resultado).toMatchObject({
    ok: true,
    datos: { intencionEfectiva: "consulta_mesa" },
  });
});
