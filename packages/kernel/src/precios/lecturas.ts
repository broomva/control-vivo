/**
 * Lecturas de precios de referencia. Solo PostgreSQL: el control de
 * sobrecosto nunca espera a ClickHouse ni a datos.gov.co.
 */
import type { BandaPrecio } from "@control-vivo/ontology";
import { conLectura, type Tx } from "../db";

interface FilaBanda {
  item_clave: string;
  nombre: string;
  unidad: string;
  n: number;
  p25_cop: string;
  mediana_cop: string;
  p75_cop: string;
  fuente_dataset: string;
  fuente_nombre: string;
  desde: string;
  hasta: string;
}

const COLUMNAS = `item_clave, nombre, unidad, n, p25_cop::text, mediana_cop::text,
  p75_cop::text, fuente_dataset, fuente_nombre, desde::text, hasta::text`;

function aBanda(fila: FilaBanda): BandaPrecio {
  return {
    itemClave: fila.item_clave,
    nombre: fila.nombre,
    unidad: fila.unidad,
    n: fila.n,
    p25Cop: BigInt(fila.p25_cop),
    medianaCop: BigInt(fila.mediana_cop),
    p75Cop: BigInt(fila.p75_cop),
    fuenteDataset: fila.fuente_dataset,
    fuenteNombre: fila.fuente_nombre,
    desde: fila.desde,
    hasta: fila.hasta,
  };
}

/** La banda de un ítem y una unidad, o null. Sirve dentro de una transacción. */
export async function buscarBanda(
  tx: Tx,
  itemClave: string,
  unidad: string,
): Promise<BandaPrecio | null> {
  const fila = await tx.query<FilaBanda>(
    `select ${COLUMNAS} from precios_referencia where item_clave = $1 and unidad = $2`,
    [itemClave, unidad],
  );
  return fila.rows[0] ? aBanda(fila.rows[0]) : null;
}

/** Todas las bandas, para la interfaz. */
export async function listarBandas(): Promise<BandaPrecio[]> {
  return conLectura(async (tx) => {
    const filas = await tx.query<FilaBanda>(
      `select ${COLUMNAS} from precios_referencia order by item_clave, unidad`,
    );
    return filas.rows.map(aBanda);
  });
}
