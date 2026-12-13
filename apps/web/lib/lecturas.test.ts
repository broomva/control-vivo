import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { conTransaccion, ejecutar } from "@control-vivo/kernel";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../packages/kernel/src/pruebas";
import { leerAlertas, leerEspina, leerResumenPublico } from "./lecturas";
import { sesionDesdeCabeceras } from "./sesion";

let base: BaseDePrueba;
let workspaceId: string;

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace();
}, 60_000);

afterAll(async () => {
  await base.cerrar();
}, 60_000);

describe("lecturas de la Mesa", () => {
  test("la etiqueta de reproducción solo corresponde al espacio con contratos reproducidos", async () => {
    const otro = await base.crearWorkspace("Con reproducción");
    await conTransaccion(async (tx) => {
      await tx.query(
        `insert into reproduccion_contratos
         (workspace_id, contrato_id, rubro, decision, motivo, valor_cop)
         values ($1, 'prueba', 'SIN_MAPEO', 'no_evaluado', 'SIN_MAPEO', 1)`,
        [otro],
      );
      return { confirmar: true, valor: undefined };
    });
    expect((await leerResumenPublico(otro)).conReproduccion).toBe(true);
    expect((await leerResumenPublico(workspaceId)).conReproduccion).toBe(false);
  });

  test("la espina se ordena por seq numérico: el evento 10 va antes que el 9", async () => {
    for (let i = 1; i <= 12; i++) {
      await ejecutar({
        workspaceId,
        actionId: "sistema.ping",
        payload: { nota: `evento ${i}` },
        mode: "commit",
        idempotencyKey: llaveDePrueba(`lecturas-${i}`),
        usuario: { id: "coordinador", rol: "coordinador" },
      });
    }
    const todas = await leerEspina(workspaceId, 200);
    const seqs = todas.eventos.map((evento) => BigInt(evento.seq));
    expect(seqs.length).toBe(12);
    for (let i = 1; i < seqs.length; i++) {
      expect(seqs[i - 1] > seqs[i]).toBe(true);
    }
    const ultimas = await leerEspina(workspaceId, 3);
    expect(ultimas.eventos.map((e) => e.seq)).toEqual(
      todas.eventos.slice(0, 3).map((e) => e.seq),
    );
    expect(ultimas.total).toBe(12);
    expect(ultimas.integra).toBe(true);
  }, 60_000);

  test("las alertas devuelven el total real aunque el listado tenga límite", async () => {
    await conTransaccion(async (tx) => {
      for (const codigo of ["UNO", "DOS", "TRES"]) {
        await tx.query(
          `insert into alertas (workspace_id, nivel, codigo, mensaje)
           values ($1, 'aviso', $2, 'alerta de prueba')`,
          [workspaceId, codigo],
        );
      }
      await tx.query(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, estado)
         values ($1, 'aviso', 'CERRADA', 'resuelta', 'resuelta')`,
        [workspaceId],
      );
      return { confirmar: true, valor: undefined };
    });
    const limitadas = await leerAlertas(workspaceId, { limite: 2 });
    expect(limitadas.filas.length).toBe(2);
    expect(limitadas.total).toBe(3);
    const todas = await leerAlertas(workspaceId, { soloAbiertas: false });
    expect(todas.total).toBe(4);
  }, 60_000);

  test("031: una identidad de proveedor no puede tener dos cuentas", async () => {
    const insertar = () =>
      conTransaccion(async (tx) => {
        await tx.query(
          `insert into auth_account ("id", "accountId", "providerId", "userId", "updatedAt")
           values (gen_random_uuid()::text, 'demo-receptor', 'credential', 'demo-receptor', now())`,
        );
        return { confirmar: true, valor: undefined };
      });
    await insertar();
    const segunda = await insertar().catch((error: { code?: string }) => error);
    expect((segunda as { code?: string }).code).toBe("23505");
  }, 60_000);

  test("un workspace escrito en mayúsculas y en minúsculas deja la cadena íntegra", async () => {
    const id = await base.crearWorkspace("Mayúsculas y minúsculas");
    const token = randomBytes(24).toString("hex");
    let n = 0;
    for (const escrito of [id.toUpperCase(), id, id.toUpperCase()]) {
      const sesion = await sesionDesdeCabeceras(
        new Headers({ authorization: `Bearer ${token}` }),
        async () => null,
        {
          NODE_ENV: "test",
          CONTROL_VIVO_AGENTE_TOKEN: token,
          CONTROL_VIVO_AGENTE_WORKSPACE: escrito,
        },
      );
      expect(sesion?.workspaceId).toBe(id);
      if (!sesion) {
        throw new Error("sin sesión");
      }
      const resultado = await ejecutar({
        workspaceId: sesion.workspaceId,
        actionId: "sistema.ping",
        payload: { nota: `escrito ${n}` },
        mode: "commit",
        idempotencyKey: llaveDePrueba(`mayusculas-${n++}`),
        usuario: sesion.usuario,
      });
      expect(resultado.eventoId).not.toBeNull();
    }
    const espina = await leerEspina(id);
    expect(espina.total).toBe(3);
    expect(espina.integra).toBe(true);
  }, 60_000);
});
