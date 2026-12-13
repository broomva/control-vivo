/**
 * Reproduce los contratos reales de SECOP II en un espacio operativo, POR EL
 * EJECUTOR del kernel: cada decisión es una decisión del motor y deja su
 * evento en la espina. La Mesa lee de ahí los cupos, las alertas y la cadena.
 *
 *   bun run db:reproducir -- --workspace <id>
 *
 * El espacio lo crea `db:cuentas`. Qué se reproduce:
 *
 *   - los rubros y topes del perfil (`scripts/datos/rubros.ts`);
 *   - cada contrato de `contratos.json`: su entidad como actor, su valor como
 *     aporte y, si el motor puede evaluarlo, su asignación al rubro que le
 *     toca según el mapeo de `reproduccion.json` (estimado, y así se dice).
 *
 * Facturas (`facturas.json`) y pagos (`pagos.json`) de SECOP II: cada fila
 * pasa por el ejecutor (`factura.secop` y `pago.secop`) con una clave
 * determinística marcada como `sin_cufe` (sin inventar CUFE ni número de
 * factura). Así la Mesa muestra las alertas reales de facturación y pago.
 *
 * Un contrato que el motor no puede evaluar queda visible como "no
 * evaluado", con su razón: persona natural, sin rubro, registro incompleto o
 * valor cero. La cobertura vive en `reproduccion_contratos`.
 *
 * Es idempotente: cada acción lleva una llave estable. Repetir la corrida
 * devuelve lo ya registrado y no agrega eventos. Se niega a escribir en un
 * espacio con movimientos que no sean de esta reproducción. No usa servicios
 * externos: RUES y DIAN son siempre los simulados del kernel.
 *
 * Códigos de salida: 0 completa; 1 error; 2 uso incorrecto o espacio ajeno.
 */
import { join } from "node:path";
import {
  type FacturaSecopCruda,
  type InsumoFactura,
  type PagoSecopCrudo,
  prepararFacturasYPagosSecop,
  reproducir,
} from "../../../scripts/datos/reproducir";
import type {
  Contrato,
  Evaluacion,
} from "../../../scripts/datos/reproducir-resumen";
import type { ProveedorInstantanea } from "../../../scripts/datos/transformar";
import { cerrarPool, conLectura, conTransaccion } from "../src/db";

export const PREFIJO_LLAVE = "reproduccion:v1:";
const CARPETA_DATOS = join(
  import.meta.dir,
  "../../../apps/web/public/datos/sismo",
);

/** Un espacio que no es de esta reproducción: no se escribe nada. */
export class EspacioAjeno extends Error {}

interface FilaSecop extends FacturaSecopCruda, PagoSecopCrudo {}

export interface EntradaReproduccion {
  contratos: Contrato[];
  proveedores: ProveedorInstantanea[];
  facturas: FilaSecop[];
  pagos: FilaSecop[];
  insumosFacturas?: InsumoFactura[];
  corteDatos: string;
}

type Resumen = Awaited<ReturnType<typeof reproducir>>;

export interface ResultadoReproduccion {
  contratos: number;
  porDecision: Record<Evaluacion["decision"], number>;
  porMotivo: Record<string, number>;
  /** Eventos que esta corrida agregó a la espina. */
  eventosNuevos: number;
  eventosTotales: number;
  coberturaNueva: number;
  facturas: { filas: number; contratos: number };
  pagos: { filas: number; contratos: number };
  resumen: Resumen;
}

async function contarEventos(workspaceId: string): Promise<number> {
  return conLectura(async (tx) => {
    const f = await tx.query<{ n: string }>(
      "select count(*)::text as n from spine_events where workspace_id = $1",
      [workspaceId],
    );
    return Number(f.rows[0].n);
  });
}

/**
 * El espacio existe y solo tiene movimientos de esta reproducción: toda
 * llave lleva el prefijo y cada evento de la espina tiene la suya. Si no hay
 * ninguna llave, el espacio debe estar virgen.
 */
export async function verificarEspacio(workspaceId: string): Promise<void> {
  await conLectura(async (tx) => {
    const ws = await tx.query<{ perfil: string; total: string }>(
      "select perfil, total_comprometido_cop::text as total from workspaces where id = $1",
      [workspaceId],
    );
    const espacio = ws.rows[0];
    if (!espacio) {
      throw new EspacioAjeno(`El espacio ${workspaceId} no existe.`);
    }
    if (espacio.perfil !== "fondo_milagro") {
      throw new EspacioAjeno(
        `El espacio tiene el perfil ${espacio.perfil}; la reproducción usa fondo_milagro.`,
      );
    }
    const cuenta = await tx.query<{
      llaves: string;
      ajenas: string;
      eventos: string;
      rubros: string;
    }>(
      `select (select count(*) from idempotency_keys where workspace_id = $1)::text as llaves,
              (select count(*) from idempotency_keys
                where workspace_id = $1 and left(key, $2::int) <> $3)::text as ajenas,
              (select count(*) from spine_events where workspace_id = $1)::text as eventos,
              (select count(*) from rubros where workspace_id = $1)::text as rubros`,
      [workspaceId, PREFIJO_LLAVE.length, PREFIJO_LLAVE],
    );
    const { llaves, ajenas, eventos, rubros } = cuenta.rows[0];
    if (ajenas !== "0" || llaves !== eventos) {
      throw new EspacioAjeno(
        "El espacio tiene movimientos que no son de esta reproducción. No se escribe nada.",
      );
    }
    if (llaves === "0" && (rubros !== "0" || espacio.total !== "0")) {
      throw new EspacioAjeno(
        "El espacio ya tiene rubros o presupuesto sin pasar por esta reproducción. No se escribe nada.",
      );
    }
  });
}

function agregarPorContrato(filas: FilaSecop[], campo: keyof FilaSecop) {
  const por = new Map<string, { n: number; cop: bigint }>();
  for (const fila of filas) {
    const previo = por.get(fila.id) ?? { n: 0, cop: 0n };
    previo.n++;
    previo.cop += BigInt(fila[campo] ?? "0");
    por.set(fila.id, previo);
  }
  return por;
}

export async function reproducirEnEspacio(
  workspaceId: string,
  entrada: EntradaReproduccion,
  motorCommit = "reproduccion",
): Promise<ResultadoReproduccion> {
  await verificarEspacio(workspaceId);
  // Las verificaciones de RUES y DIAN son las simuladas, aunque el entorno
  // tenga una llave de Croma: la reproducción no sale a la red.
  process.env.CONTROL_VIVO_VERIFICADOR = "simulado";
  const antes = await contarEventos(workspaceId);
  const secop = prepararFacturasYPagosSecop(
    entrada.facturas,
    entrada.pagos,
    entrada.insumosFacturas ?? [],
  );
  const resumen = await reproducir(
    {
      contratos: entrada.contratos,
      proveedores: entrada.proveedores,
      facturas: secop.facturas,
      pagos: secop.pagos,
      corteDatos: entrada.corteDatos,
      motorCommit,
    },
    workspaceId,
    { hospedada: true, reanudable: { prefijo: PREFIJO_LLAVE } },
  );
  const despues = await contarEventos(workspaceId);

  const valores = new Map(entrada.contratos.map((c) => [c.id, c.valorCop]));
  const facturas = agregarPorContrato(entrada.facturas, "valorTotalCop");
  const pagos = agregarPorContrato(entrada.pagos, "valorAPagarCop");
  const coberturaNueva = await conTransaccion(async (tx) => {
    let nuevas = 0;
    for (const c of resumen.contratos) {
      const f = facturas.get(c.id) ?? { n: 0, cop: 0n };
      const p = pagos.get(c.id) ?? { n: 0, cop: 0n };
      const r = await tx.query(
        `insert into reproduccion_contratos
           (workspace_id, contrato_id, rubro, decision, motivo, alertas,
            valor_cop, facturas_n, facturas_cop, pagos_n, pagos_cop)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (workspace_id, contrato_id) do nothing`,
        [
          workspaceId,
          c.id,
          c.rubro,
          c.decision,
          c.decision === "no_evaluado" ? c.motivo : null,
          c.alertas,
          valores.get(c.id) ?? "0",
          f.n,
          f.cop.toString(),
          p.n,
          p.cop.toString(),
        ],
      );
      nuevas += r.rowCount ?? 0;
    }
    return { confirmar: true, valor: nuevas };
  });

  const porDecision: ResultadoReproduccion["porDecision"] = {
    permitido: 0,
    revision: 0,
    bloqueado: 0,
    no_evaluado: 0,
  };
  const porMotivo: Record<string, number> = {};
  for (const c of resumen.contratos) {
    porDecision[c.decision]++;
    if (c.decision === "no_evaluado") {
      porMotivo[c.motivo] = (porMotivo[c.motivo] ?? 0) + 1;
    }
  }
  return {
    contratos: resumen.contratos.length,
    porDecision,
    porMotivo,
    eventosNuevos: despues - antes,
    eventosTotales: despues,
    coberturaNueva,
    facturas: { filas: entrada.facturas.length, contratos: facturas.size },
    pagos: { filas: entrada.pagos.length, contratos: pagos.size },
    resumen,
  };
}

export async function leerEntrada(
  carpeta = CARPETA_DATOS,
): Promise<EntradaReproduccion> {
  const leer = <T>(nombre: string) =>
    Bun.file(join(carpeta, nombre)).json() as Promise<T>;
  const rutaInsumos = join(
    import.meta.dir,
    "../../../scripts/datos/insumos-reglas.json",
  );
  const [contratos, proveedores, facturas, pagos, meta, insumos] =
    await Promise.all([
      leer<Contrato[]>("contratos.json"),
      leer<ProveedorInstantanea[]>("proveedores.json"),
      leer<{ registros: FilaSecop[] }>("facturas.json"),
      leer<{ registros: FilaSecop[] }>("pagos.json"),
      leer<{ corteDatos: string }>("meta.json"),
      Bun.file(rutaInsumos).json() as Promise<{ facturas: InsumoFactura[] }>,
    ]);
  return {
    contratos,
    proveedores,
    facturas: facturas.registros,
    pagos: pagos.registros,
    insumosFacturas: insumos.facturas,
    corteDatos: meta.corteDatos,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function valorDe(argumentos: readonly string[], nombre: string) {
  const i = argumentos.indexOf(`--${nombre}`);
  if (i >= 0) return argumentos[i + 1];
  return argumentos
    .find((a) => a.startsWith(`--${nombre}=`))
    ?.slice(nombre.length + 3);
}

/** Lo que hace `bun run db:reproducir`. Devuelve el código de salida. */
export async function principal(
  argumentos: readonly string[],
  imprimir: (linea: string) => void,
): Promise<number> {
  const workspaceId = valorDe(argumentos, "workspace");
  if (!workspaceId || !UUID.test(workspaceId)) {
    imprimir("Uso: bun run db:reproducir -- --workspace <id del espacio>");
    return 2;
  }
  let r: ResultadoReproduccion;
  try {
    r = await reproducirEnEspacio(workspaceId, await leerEntrada());
  } catch (error) {
    if (error instanceof EspacioAjeno) {
      imprimir(`SE NIEGA: ${error.message}`);
      return 2;
    }
    throw error;
  }
  imprimir(`Espacio ${workspaceId}.`);
  imprimir(
    `Contratos ${r.contratos} · permitidos ${r.porDecision.permitido} · en revisión ${r.porDecision.revision} · bloqueados ${r.porDecision.bloqueado} · no evaluados ${r.porDecision.no_evaluado}`,
  );
  for (const [motivo, n] of Object.entries(r.porMotivo)) {
    imprimir(`  no evaluado por ${motivo}: ${n}`);
  }
  const secop = r.resumen.facturacionSecop;
  imprimir(
    `Facturas SECOP II (sin_cufe; SECOP no publica CUFE): ${r.facturas.filas} en ${r.facturas.contratos} contratos; pagos: ${r.pagos.filas} en ${r.pagos.contratos}. Alertas de facturación/pago: ${secop?.alertas ?? 0}.`,
  );
  imprimir(
    `Eventos nuevos en la espina: ${r.eventosNuevos} (total ${r.eventosTotales}). Cobertura nueva: ${r.coberturaNueva}.`,
  );
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await principal(process.argv.slice(2), (linea) =>
      console.log(linea),
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await cerrarPool();
  }
}
