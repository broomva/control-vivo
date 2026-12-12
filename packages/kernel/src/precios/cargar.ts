/**
 * Copia las bandas calculadas en ClickHouse a `precios_referencia`. Reemplaza
 * todas las bandas de la misma fuente en una sola transacción: quien lee ve
 * las bandas anteriores o las nuevas, nunca una mezcla.
 */
import { conTransaccion } from "../db";
import { ITEMS_REFERENCIA } from "./catalogo";
import type { BandaClickHouse } from "./clickhouse";

export interface BandaACargar {
  itemClave: string;
  nombre: string;
  unidad: string;
  n: number;
  descartadas: number;
  /** Mínimo y máximo antes de descartar atípicos; solo se informan, no se guardan. */
  minimoCrudoCop?: bigint;
  maximoCrudoCop?: bigint;
  p25Cop: bigint;
  medianaCop: bigint;
  p75Cop: bigint;
  fuenteDataset: string;
  fuenteNombre: string;
  desde: string;
  hasta: string;
}

/** Traduce una fila de ClickHouse; el nombre legible sale del catálogo. */
export function bandaDesdeClickHouse(
  fila: BandaClickHouse,
  fuenteNombre: string,
): BandaACargar {
  const item = ITEMS_REFERENCIA.find((i) => i.clave === fila.item_clave);
  if (!item) {
    throw new Error(`Ítem fuera del catálogo: ${fila.item_clave}`);
  }
  return {
    itemClave: fila.item_clave,
    nombre: item.nombre,
    unidad: fila.unidad,
    n: Number(fila.n),
    descartadas: Number(fila.descartadas),
    minimoCrudoCop: BigInt(fila.minimo_crudo),
    maximoCrudoCop: BigInt(fila.maximo_crudo),
    p25Cop: BigInt(fila.p25_cop),
    medianaCop: BigInt(fila.mediana_cop),
    p75Cop: BigInt(fila.p75_cop),
    fuenteDataset: fila.dataset_id,
    fuenteNombre,
    desde: fila.desde,
    hasta: fila.hasta,
  };
}

export async function cargarBandas(
  fuenteDataset: string,
  bandas: BandaACargar[],
): Promise<number> {
  for (const banda of bandas) {
    if (banda.fuenteDataset !== fuenteDataset) {
      throw new Error(
        `La banda ${banda.itemClave} viene de ${banda.fuenteDataset}, no de ${fuenteDataset}`,
      );
    }
  }
  // Una carga sin bandas no es "no hay precios": es una descarga rota. Se
  // rechaza antes de borrar, para que las referencias vigentes sigan ahí.
  if (bandas.length === 0) {
    throw new Error(
      `Sin bandas para ${fuenteDataset}: no se reemplazan las referencias vigentes`,
    );
  }
  return conTransaccion(async (tx) => {
    await tx.query("delete from precios_referencia where fuente_dataset = $1", [
      fuenteDataset,
    ]);
    for (const banda of bandas) {
      await tx.query(
        `insert into precios_referencia
           (item_clave, nombre, unidad, n, descartadas, p25_cop, mediana_cop, p75_cop,
            fuente_dataset, fuente_nombre, desde, hasta)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          banda.itemClave,
          banda.nombre,
          banda.unidad,
          banda.n,
          banda.descartadas,
          banda.p25Cop.toString(),
          banda.medianaCop.toString(),
          banda.p75Cop.toString(),
          banda.fuenteDataset,
          banda.fuenteNombre,
          banda.desde,
          banda.hasta,
        ],
      );
    }
    return { confirmar: true, valor: bandas.length };
  });
}
