import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { conLectura, ejecutar, verificarEspina } from "@control-vivo/kernel";
import type { ResumenFacturacionSecop } from "../../../scripts/datos/reproducir-resumen";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../src/pruebas";
import {
  type EntradaReproduccion,
  EspacioAjeno,
  leerEntrada,
  PREFIJO_LLAVE,
  principal,
  type ResultadoReproduccion,
  reproducirEnEspacio,
  verificarEspacio,
} from "./reproducir";

interface Publicado {
  id: string;
  decision: "permitido" | "revision" | "bloqueado" | "no_evaluado";
  motivo?: string;
  alertas: string[];
}
interface Reproduccion {
  totales: {
    contratos: number;
    permitidos: { n: number };
    revision: { n: number };
    bloqueados: { n: number };
    noEvaluados: { n: number; porMotivo: Record<string, { n: number }> };
  };
  facturacionSecop?: ResumenFacturacionSecop;
  contratos: Publicado[];
}

const CARPETA = join(import.meta.dir, "../../../apps/web/public/datos/sismo");

let base: BaseDePrueba;
let entrada: EntradaReproduccion;
let publicado: Reproduccion;
let workspaceId: string;
let primera: ResultadoReproduccion;

function contar(filas: { decision: string }[]) {
  const n = { permitido: 0, revision: 0, bloqueado: 0, no_evaluado: 0 };
  for (const f of filas) n[f.decision as keyof typeof n]++;
  return n;
}

const espera = 60_000;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
  entrada = await leerEntrada();
  publicado = await Bun.file(join(CARPETA, "reproduccion.json")).json();
  workspaceId = await base.crearWorkspace("Sismo 2026 · contratos reales");
  primera = await reproducirEnEspacio(workspaceId, entrada);
}, espera);
afterAll(async () => await base.cerrar(), espera);

describe("reproducción de contratos reales por el ejecutor", () => {
  test("cada contrato recibe la decisión de reproduccion.json", () => {
    expect(primera.contratos).toBe(entrada.contratos.length);
    const porId = new Map(primera.resumen.contratos.map((c) => [c.id, c]));
    for (const esperado of publicado.contratos) {
      const real = porId.get(esperado.id);
      expect(real?.decision).toBe(esperado.decision);
      if (esperado.decision === "no_evaluado") {
        expect(real).toMatchObject({ motivo: esperado.motivo });
      }
    }
  });

  test("cada contrato conserva todas y solo las alertas publicadas", () => {
    const porId = new Map(primera.resumen.contratos.map((c) => [c.id, c]));
    for (const esperado of publicado.contratos) {
      expect(porId.get(esperado.id)?.alertas).toEqual(esperado.alertas);
    }
  });

  test("los conteos de una rebanada coinciden con reproduccion.json", () => {
    // Una rebanada: los contratos de las primeras diez entidades por NIT.
    const nits = new Set(
      [...new Set(entrada.contratos.map((c) => c.entidad.nit))]
        .sort()
        .slice(0, 10),
    );
    const ids = new Set(
      entrada.contratos.filter((c) => nits.has(c.entidad.nit)).map((c) => c.id),
    );
    expect(ids.size).toBeGreaterThan(20);
    const delMotor = primera.resumen.contratos.filter((c) => ids.has(c.id));
    const delPublicado = publicado.contratos.filter((c) => ids.has(c.id));
    expect(contar(delMotor)).toEqual(contar(delPublicado));
  });

  test("los totales por decisión y por motivo coinciden con reproduccion.json", () => {
    const t = publicado.totales;
    expect(primera.porDecision).toEqual({
      permitido: t.permitidos.n,
      revision: t.revision.n,
      bloqueado: t.bloqueados.n,
      no_evaluado: t.noEvaluados.n,
    });
    for (const [motivo, { n }] of Object.entries(t.noEvaluados.porMotivo)) {
      expect(primera.porMotivo[motivo] ?? 0).toBe(n);
    }
  });

  test("los no evaluados quedan visibles con su razón, y los evaluados sin ella", async () => {
    const filas = await conLectura(async (tx) => {
      const r = await tx.query<{
        decision: string;
        motivo: string | null;
        n: string;
      }>(
        `select decision, motivo, count(*)::text as n from reproduccion_contratos
          where workspace_id = $1 group by 1, 2`,
        [workspaceId],
      );
      return r.rows;
    });
    const total = filas.reduce((n, f) => n + Number(f.n), 0);
    expect(total).toBe(entrada.contratos.length);
    for (const f of filas) {
      expect(f.decision === "no_evaluado").toBe(f.motivo !== null);
    }
    const noEvaluados = filas.filter((f) => f.decision === "no_evaluado");
    expect(noEvaluados.reduce((n, f) => n + Number(f.n), 0)).toBe(
      publicado.totales.noEvaluados.n,
    );
  });

  test("el cupo se recalcula con el total que dejan los contratos reales", async () => {
    const fila = await conLectura(async (tx) => {
      const r = await tx.query<{ total: string; apartado: string }>(
        `select w.total_comprometido_cop::text as total,
                (select coalesce(sum(apartada_cop), 0)::text from rubros
                  where workspace_id = w.id) as apartado
           from workspaces w where w.id = $1`,
        [workspaceId],
      );
      return r.rows[0];
    });
    const suma = entrada.contratos.reduce((n, c) => n + BigInt(c.valorCop), 0n);
    expect(fila.total).toBe(suma.toString());
    const apartado = primera.resumen.contratos
      .filter((c) => c.decision !== "no_evaluado" && c.decision !== "bloqueado")
      .reduce(
        (n, c) =>
          n +
          BigInt(entrada.contratos.find((x) => x.id === c.id)?.valorCop ?? "0"),
        0n,
      );
    expect(BigInt(fila.apartado)).toBe(apartado);
  });

  test("la espina queda íntegra y cada evento lleva una llave de la reproducción", async () => {
    const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
    expect(espina.integra).toBe(true);
    expect(espina.eventos).toBe(primera.eventosTotales);
    const ajenas = await conLectura(async (tx) => {
      const r = await tx.query<{ n: string }>(
        "select count(*)::text as n from idempotency_keys where workspace_id = $1 and left(key, $2::int) <> $3",
        [workspaceId, PREFIJO_LLAVE.length, PREFIJO_LLAVE],
      );
      return r.rows[0].n;
    });
    expect(ajenas).toBe("0");
  });

  test("las facturas y los pagos de SECOP pasan por el motor como sin_cufe sin inventar CUFEs", async () => {
    const f = await conLectura(async (tx) => {
      const r = await tx.query<{
        n: string;
        pagos: string;
        facturas_motor: string;
        secop_facturas: string;
        secop_sin_cufe: string;
        secop_pagos: string;
      }>(
        `select coalesce(sum(facturas_n), 0)::text as n,
                coalesce(sum(pagos_n), 0)::text as pagos,
                (select count(*) from facturas where workspace_id = $1)::text as facturas_motor,
                (select count(*) from secop_facturas where workspace_id = $1)::text as secop_facturas,
                (select count(*) from secop_facturas where workspace_id = $1 and sin_cufe)::text as secop_sin_cufe,
                (select count(*) from secop_pagos where workspace_id = $1)::text as secop_pagos
           from reproduccion_contratos where workspace_id = $1`,
        [workspaceId],
      );
      return r.rows[0];
    });
    expect(Number(f.n)).toBe(entrada.facturas.length);
    expect(Number(f.pagos)).toBe(entrada.pagos.length);
    expect(f.facturas_motor).toBe("0");
    expect(Number(f.secop_facturas)).toBe(entrada.facturas.length);
    expect(Number(f.secop_sin_cufe)).toBe(entrada.facturas.length);
    expect(Number(f.secop_pagos)).toBe(entrada.pagos.length);
    expect(primera.resumen.facturacionSecop).toEqual(
      publicado.facturacionSecop,
    );
  });

  test(
    "repetir la corrida no agrega nada",
    async () => {
      const antes = await conLectura(async (tx) => {
        const r = await tx.query<{ f: string; p: string; a: string }>(
          `select (select count(*) from secop_facturas where workspace_id = $1)::text as f,
                (select count(*) from secop_pagos where workspace_id = $1)::text as p,
                (select count(*) from alertas where workspace_id = $1)::text as a`,
          [workspaceId],
        );
        return r.rows[0];
      });
      const segunda = await reproducirEnEspacio(workspaceId, entrada);
      const despues = await conLectura(async (tx) => {
        const r = await tx.query<{ f: string; p: string; a: string }>(
          `select (select count(*) from secop_facturas where workspace_id = $1)::text as f,
                (select count(*) from secop_pagos where workspace_id = $1)::text as p,
                (select count(*) from alertas where workspace_id = $1)::text as a`,
          [workspaceId],
        );
        return r.rows[0];
      });
      expect(segunda.eventosNuevos).toBe(0);
      expect(segunda.coberturaNueva).toBe(0);
      expect(segunda.eventosTotales).toBe(primera.eventosTotales);
      expect(segunda.porDecision).toEqual(primera.porDecision);
      expect(segunda.resumen.facturacionSecop).toEqual(
        primera.resumen.facturacionSecop,
      );
      expect(despues).toEqual(antes);
    },
    espera,
  );

  test("se niega en un espacio con movimientos ajenos y no escribe", async () => {
    const ajeno = await base.crearWorkspace("Otro espacio");
    const r = await ejecutar({
      workspaceId: ajeno,
      actionId: "actor.registrar",
      payload: {
        nombre: "Entidad de prueba",
        tipo: "publico",
        nit: "900000000",
      },
      mode: "commit",
      usuario: { id: "prueba-coordinador", rol: "coordinador" },
      idempotencyKey: llaveDePrueba("ajeno"),
    });
    expect(r.eventoId).not.toBeNull();
    await expect(verificarEspacio(ajeno)).rejects.toBeInstanceOf(EspacioAjeno);
    await expect(reproducirEnEspacio(ajeno, entrada)).rejects.toBeInstanceOf(
      EspacioAjeno,
    );
    const eventos = await conLectura(async (tx) => {
      const f = await tx.query<{ n: string }>(
        "select count(*)::text as n from spine_events where workspace_id = $1",
        [ajeno],
      );
      return f.rows[0].n;
    });
    expect(eventos).toBe("1");
    await expect(
      verificarEspacio("00000000-0000-4000-8000-000000000000"),
    ).rejects.toBeInstanceOf(EspacioAjeno);
  });

  test(
    "la línea de comandos pide el espacio y resume sin tocar claves",
    async () => {
      const lineas: string[] = [];
      expect(await principal([], (l) => lineas.push(l))).toBe(2);
      expect(await principal(["--workspace", "no-es-un-id"], () => {})).toBe(2);
      const ok = await principal(["--workspace", workspaceId], (l) =>
        lineas.push(l),
      );
      expect(ok).toBe(0);
      const salida = lineas.join("\n");
      expect(salida).toContain("no evaluados 936");
      expect(salida).toContain("Eventos nuevos en la espina: 0");
      expect(salida).toContain("sin_cufe");
      expect(salida).toContain("Alertas de facturación/pago:");
    },
    espera,
  );
});
