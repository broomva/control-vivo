import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { conTransaccion } from "@control-vivo/kernel";
import { cargarInstantaneaDefault } from "@/lib/agente/datos-publicos";
import { AVISO_CASO } from "@/lib/casos-control";
import { sesionDesdeCabeceras } from "@/lib/sesion";
import {
  type BaseDePrueba,
  prepararBaseDePrueba,
} from "../../../../../../packages/kernel/src/pruebas";
import { usarResolvedorSesionEnPruebas } from "../../lecturas/compartido";
import { GET } from "./route";

const credencial = randomBytes(24).toString("hex");
const urlPrevia = process.env.CONTROL_VIVO_URL_PUBLICA;
let base: BaseDePrueba;
let workspaceId: string;
let alertaId: string;

const hash = (nombre: string) =>
  createHash("sha256").update(`caso-${nombre}`, "utf8").digest("hex");

/** Un aviso proactivo entregado a `destinatario` sobre la alerta de prueba. */
async function aviso(
  destinatario: string,
  idSalida: string,
  ofreceCaso: boolean,
  haceMinutos: number,
  entregadoHaceMinutos = haceMinutos,
) {
  await conTransaccion(async (tx) => {
    await tx.query(
      `insert into agente_mensajes (workspace_id, canal, id_proveedor, destinatario_hash, rol,
         estado, intencion, marca_proveedor_en, envio_iniciado_en, id_salida_proveedor,
         cuerpo_renderizado, actualizado_en)
       values ($1, 'whatsapp', $2, $3, 'coordinador', 'respondido', 'alertas',
         now(), now() - make_interval(secs => $4::float8 * 60), $5, $6,
         now() - make_interval(secs => $7::float8 * 60))`,
      [
        workspaceId,
        `proactivo:${alertaId}:${idSalida}`,
        hash(destinatario),
        haceMinutos,
        idSalida,
        `Alerta abierta en la Mesa.${ofreceCaso ? ` ${AVISO_CASO}` : ""}`,
        entregadoHaceMinutos,
      ],
    );
    return { confirmar: true, valor: undefined };
  });
}

function pedir(destinatario: string, respuestaA?: string) {
  const q = new URLSearchParams({ destinatarioHash: hash(destinatario) });
  if (respuestaA) q.set("respuestaA", respuestaA);
  return consultar(q);
}

function consultar(q: URLSearchParams) {
  return GET(
    new Request(`http://localhost/api/agente/caso?${q}`, {
      headers: { authorization: `Bearer ${credencial}` },
    }),
  );
}

beforeAll(async () => {
  process.env.CONTROL_VIVO_URL_PUBLICA = "https://control-vivo.example";
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Ruta Caso Agente");
  usarResolvedorSesionEnPruebas((solicitud) =>
    sesionDesdeCabeceras(solicitud.headers, async () => null, {
      NODE_ENV: "test",
      CONTROL_VIVO_AGENTE_TOKEN: credencial,
      CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
    }),
  );
  alertaId = await conTransaccion(async (tx) => {
    const fila = await tx.query<{ id: string }>(
      `insert into alertas (workspace_id, nivel, codigo, mensaje)
       values ($1, 'revision', 'SIN_CATALOGO', 'Compra sin catálogo') returning id`,
      [workspaceId],
    );
    return { confirmar: true, valor: fila.rows[0].id };
  });
}, 60_000);

afterAll(async () => {
  usarResolvedorSesionEnPruebas();
  if (urlPrevia === undefined) delete process.env.CONTROL_VIVO_URL_PUBLICA;
  else process.env.CONTROL_VIVO_URL_PUBLICA = urlPrevia;
  await base.cerrar();
}, 30_000);

describe("GET /api/agente/caso por aviso", () => {
  test("sin cita, el último aviso que ofreció CASO prepara el caso", async () => {
    await aviso("ofrecido", "wamid.ofrecido", true, 5);
    const r = await pedir("ofrecido");
    expect(r.status).toBe(200);
  });

  test("sin cita, las veinticuatro horas cuentan desde la entrega, no desde el inicio del envío", async () => {
    // Empezó a enviarse hace 24 h y 0,5 min, y quedó entregado hace 23 h 59,5 min.
    await aviso(
      "al-limite",
      "wamid.al-limite",
      true,
      24 * 60 + 0.5,
      24 * 60 - 0.5,
    );
    expect((await pedir("al-limite")).status).toBe(200);
    await aviso("vencido", "wamid.vencido", true, 24 * 60 + 2, 24 * 60 + 1);
    expect((await pedir("vencido")).status).toBe(404);
  });

  test("sin cita, el último aviso es el último entregado, aunque haya empezado a enviarse antes", async () => {
    // A empezó a enviarse antes y se entregó después, sin oferta; B ofreció CASO.
    await aviso("orden", "wamid.orden-a", false, 10, 2);
    await aviso("orden", "wamid.orden-b", true, 9, 3);
    expect((await pedir("orden")).status).toBe(404);
  });

  test("sin cita, si el último aviso no ofreció CASO no se recupera uno anterior", async () => {
    await aviso("viejo", "wamid.viejo-1", true, 30);
    await aviso("viejo", "wamid.viejo-2", false, 5);
    expect((await pedir("viejo")).status).toBe(404);
  });

  test("citando un aviso entregado a esa persona, el caso se prepara aunque el aviso no ofreciera CASO", async () => {
    await aviso("citado", "wamid.citado", false, 60 * 48);
    const r = await pedir("citado", "wamid.citado");
    expect(r.status).toBe(200);
    expect((await r.json()).aviso).toBe(AVISO_CASO);
  });

  test("citar un aviso entregado a otra persona no prepara el caso", async () => {
    await aviso("dueno", "wamid.ajeno", true, 5);
    expect((await pedir("otra", "wamid.ajeno")).status).toBe(404);
  });
});

describe("GET /api/agente/caso por alerta y contrato", () => {
  test("un código de regla con un contrato no usa la reproducción del corte sin alerta abierta", async () => {
    const corte = await cargarInstantaneaDefault();
    const reproducido = corte?.reproduccion?.contratos.find(
      (c) => new Set(c.alertas).size === 1,
    );
    if (!reproducido)
      throw new Error("el corte no trae un contrato reproducido");
    // Solo el contrato: la reproducción del corte prepara el caso.
    expect(
      (await consultar(new URLSearchParams({ contrato: reproducido.id })))
        .status,
    ).toBe(200);
    // Código de regla y contrato, sin alerta abierta en la Mesa: no hay caso.
    expect(
      (
        await consultar(
          new URLSearchParams({
            alerta: reproducido.alertas[0],
            contrato: reproducido.id,
          }),
        )
      ).status,
    ).toBe(404);
  });

  test("un contrato con varias reglas en el corte y sin alerta en la Mesa no pide una alerta que no existe", async () => {
    const corte = await cargarInstantaneaDefault();
    const varias = corte?.reproduccion?.contratos.find(
      (c) => new Set(c.alertas).size > 1,
    );
    if (!varias)
      throw new Error("el corte no trae un contrato con varias reglas");
    const r = await consultar(new URLSearchParams({ contrato: varias.id }));
    expect(r.status).toBe(409);
    const cuerpo = JSON.stringify(await r.json());
    expect(cuerpo).not.toContain("Indica la alerta concreta");
    expect(cuerpo).toContain("ninguna alerta abierta en la Mesa");
  });

  test("por contrato solo cuentan las alertas abiertas de la Mesa", async () => {
    const contrato = "CO1.PCCNTR.990000001";
    await conTransaccion(async (tx) => {
      for (const estado of ["abierta", "resuelta"])
        await tx.query(
          `insert into alertas (workspace_id, nivel, codigo, mensaje, estado, datos)
           values ($1, 'revision', 'SIN_CATALOGO', 'Compra sin catálogo', $2, $3)`,
          [workspaceId, estado, JSON.stringify({ contratoId: contrato })],
        );
      return { confirmar: true, valor: undefined };
    });
    // Una abierta y una resuelta: no es ambiguo, el caso sale de la abierta.
    expect((await consultar(new URLSearchParams({ contrato }))).status).toBe(
      200,
    );
  });
});
