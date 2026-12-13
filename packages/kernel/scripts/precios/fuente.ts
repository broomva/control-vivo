/**
 * Descarga de la Tienda Virtual del Estado Colombiano en datos.gov.co (API
 * Socrata, sin token). Educada: páginas de 1 000 filas y una pausa entre
 * pedidos. Los nombres de proveedores no se piden: no salen de la fuente.
 */
import {
  aceptaDescripcion,
  DESDE_FECHA,
  FUENTE_TVEC_ITEMS,
  FUENTE_TVEC_ORDENES,
  type ItemReferencia,
} from "../../src/precios/catalogo";
import type { FilaCompra } from "../../src/precios/clickhouse";

const PAGINA = 1_000;
const PAUSA_MS = 350;
/**
 * Tope de páginas por ítem (100 000 filas). Si una fuente nunca entrega una
 * página corta, la descarga se aborta antes de reemplazar nada.
 */
export const MAX_PAGINAS = 100;

export interface OpcionesDescarga {
  maxPaginas?: number;
  pausaMs?: number;
}

const esperar = (ms: number) =>
  new Promise((resolver) => setTimeout(resolver, ms));

async function pedir<T>(
  url: string,
  parametros: Record<string, string>,
  pausaMs = PAUSA_MS,
) {
  const destino = new URL(url);
  for (const [llave, valor] of Object.entries(parametros)) {
    destino.searchParams.set(llave, valor);
  }
  await esperar(pausaMs);
  const respuesta = await fetch(destino, {
    headers: { Accept: "application/json" },
  });
  if (!respuesta.ok) {
    throw new Error(
      `datos.gov.co respondió ${respuesta.status}: ${(await respuesta.text()).slice(0, 300)}`,
    );
  }
  return (await respuesta.json()) as T[];
}

/**
 * "74233.399999999994" → 74233n. Redondea a peso entero, la mitad hacia
 * arriba, sin pasar por flotante. Un texto que no es un decimal devuelve null.
 */
export function pesosDesdeDecimal(texto: string): bigint | null {
  const partes = /^(\d+)(?:\.(\d*))?$/.exec(texto.trim());
  if (!partes) {
    return null;
  }
  const entero = BigInt(partes[1]);
  const primerDecimal = partes[2]?.[0] ?? "0";
  return primerDecimal >= "5" ? entero + 1n : entero;
}

interface FilaItemFuente {
  ":id": string;
  orden_de_compra?: string;
  fecha?: string;
  item?: string;
  price?: string;
  qty?: string;
  unidad_de_medida?: string;
  entidad?: string;
}

export interface Descarga {
  filas: FilaCompra[];
  /** Filas que trajo el prefiltro SoQL, por ítem. */
  descargadas: Record<string, number>;
  /** Filas del prefiltro cuya descripción no es el ítem (aceptaDescripcion). */
  rechazadas: Record<string, number>;
  /** Filas sin precio entero legible o sin fecha: no se cargan. */
  ilegibles: number;
}

export async function descargarItems(
  items: readonly ItemReferencia[],
  { maxPaginas = MAX_PAGINAS, pausaMs = PAUSA_MS }: OpcionesDescarga = {},
): Promise<Descarga> {
  const filas: FilaCompra[] = [];
  const descargadas: Record<string, number> = {};
  const rechazadas: Record<string, number> = {};
  let ilegibles = 0;
  for (const item of items) {
    descargadas[item.clave] = 0;
    rechazadas[item.clave] = 0;
    for (let numero = 0; ; numero += 1) {
      if (numero >= maxPaginas) {
        throw new Error(
          `${item.clave}: ${maxPaginas} páginas completas sin llegar al final de ${FUENTE_TVEC_ITEMS.dataset}. Descarga abortada; no se reemplaza ninguna referencia.`,
        );
      }
      const pagina = await pedir<FilaItemFuente>(
        FUENTE_TVEC_ITEMS.url,
        {
          $select:
            ":id, orden_de_compra, fecha, item, price, qty, unidad_de_medida, entidad",
          $where: `(${item.filtroSoql}) and price > 0 and fecha >= '${DESDE_FECHA}'`,
          $order: ":id",
          $limit: String(PAGINA),
          $offset: String(numero * PAGINA),
        },
        pausaMs,
      );
      descargadas[item.clave] += pagina.length;
      for (const fila of pagina) {
        if (!aceptaDescripcion(item, fila.item ?? "")) {
          rechazadas[item.clave] += 1;
          continue;
        }
        const precio = pesosDesdeDecimal(fila.price ?? "");
        if (precio === null || precio <= 0n || !fila.fecha) {
          ilegibles += 1;
          continue;
        }
        const unidadFuente = fila.unidad_de_medida ?? "";
        filas.push({
          dataset_id: FUENTE_TVEC_ITEMS.dataset,
          fila_id: fila[":id"],
          orden_de_compra: fila.orden_de_compra ?? "",
          fecha: fila.fecha.slice(0, 10),
          item_descripcion: fila.item ?? "",
          unidad_fuente: unidadFuente,
          item_clave: item.clave,
          // Una unidad que el catálogo no reconoce se guarda, pero no forma banda.
          unidad: Object.hasOwn(item.unidades, unidadFuente)
            ? item.unidades[unidadFuente]
            : "",
          precio_unitario_cop: precio.toString(),
          cantidad: Number(fila.qty ?? "0") || 0,
          entidad: fila.entidad ?? "",
          departamento: "",
        });
      }
      if (pagina.length < PAGINA) {
        break;
      }
    }
  }
  return { filas, descargadas, rechazadas, ilegibles };
}

interface FilaOrdenFuente {
  identificador_de_la_orden: string;
  entidad?: string;
  departamento?: string;
}

/** Completa entidad y departamento desde el consolidado de órdenes. */
export async function completarOrdenes(filas: FilaCompra[]): Promise<number> {
  const ordenes = [
    ...new Set(
      filas.map((f) => f.orden_de_compra).filter((o) => /^\d+$/.test(o)),
    ),
  ];
  const datos = new Map<string, FilaOrdenFuente>();
  for (let i = 0; i < ordenes.length; i += 150) {
    const lote = ordenes.slice(i, i + 150);
    const pagina = await pedir<FilaOrdenFuente>(FUENTE_TVEC_ORDENES.url, {
      $select: "identificador_de_la_orden, entidad, departamento",
      $where: `identificador_de_la_orden in (${lote.map((o) => `'${o}'`).join(", ")})`,
      $limit: String(PAGINA),
    });
    for (const orden of pagina) {
      datos.set(orden.identificador_de_la_orden, orden);
    }
  }
  let completadas = 0;
  for (const fila of filas) {
    const orden = datos.get(fila.orden_de_compra);
    if (!orden) {
      continue;
    }
    completadas += 1;
    fila.departamento = orden.departamento ?? "";
    if (!fila.entidad || fila.entidad === "No definido") {
      fila.entidad = orden.entidad ?? fila.entidad;
    }
  }
  return completadas;
}

export interface ResumenConjunto {
  dataset: string;
  filas: string;
  desde: string;
  hasta: string;
}

/** Tamaño y fechas de un conjunto completo, tal como lo reporta Socrata hoy. */
export async function resumirConjunto(
  dataset: string,
  url: string,
  columnaFecha: string,
): Promise<ResumenConjunto> {
  const [fila] = await pedir<{ filas: string; desde?: string; hasta?: string }>(
    url,
    {
      $select: `count(*) as filas, min(${columnaFecha}) as desde, max(${columnaFecha}) as hasta`,
    },
  );
  return {
    dataset,
    filas: fila.filas,
    desde: fila.desde?.slice(0, 10) ?? "",
    hasta: fila.hasta?.slice(0, 10) ?? "",
  };
}
