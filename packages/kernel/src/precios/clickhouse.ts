/**
 * ClickHouse Cloud por su interfaz HTTPS, con `fetch`. ClickHouse solo calcula
 * las bandas; nunca decide. Nada del camino del dinero llama a este archivo.
 */

export const BASE_CLICKHOUSE = "control_vivo";

function credenciales(): { url: string; usuario: string; clave: string } {
  const url = process.env.CLICKHOUSE_URL;
  const usuario = process.env.CLICKHOUSE_USER;
  const clave = process.env.CLICKHOUSE_PASSWORD;
  if (!url || !usuario || !clave) {
    throw new Error(
      "Faltan CLICKHOUSE_URL, CLICKHOUSE_USER o CLICKHOUSE_PASSWORD",
    );
  }
  return { url, usuario, clave };
}

/**
 * Corre una sentencia. Con `datos`, la sentencia va en la URL y los datos en el
 * cuerpo (para INSERT ... FORMAT JSONEachRow).
 */
export async function consultarClickHouse(
  sql: string,
  datos?: string,
): Promise<string> {
  const { url, usuario, clave } = credenciales();
  const destino = new URL(url);
  if (datos !== undefined) {
    destino.searchParams.set("query", sql);
  }
  const respuesta = await fetch(destino, {
    method: "POST",
    headers: {
      "X-ClickHouse-User": usuario,
      "X-ClickHouse-Key": clave,
      "Content-Type": "text/plain; charset=utf-8",
    },
    body: datos ?? sql,
  });
  const texto = await respuesta.text();
  if (!respuesta.ok) {
    throw new Error(
      `ClickHouse respondió ${respuesta.status}: ${texto.slice(0, 500)}`,
    );
  }
  return texto;
}

export async function filasClickHouse<T>(sql: string): Promise<T[]> {
  const texto = await consultarClickHouse(`${sql}\nFORMAT JSONEachRow`);
  return texto
    .split("\n")
    .filter((linea) => linea.trim() !== "")
    .map((linea) => JSON.parse(linea) as T);
}

/** Tabla cruda: una fila por ítem de orden de compra, tal como vino. */
const TABLA_CRUDA = `
CREATE TABLE IF NOT EXISTS ${BASE_CLICKHOUSE}.compras_items (
  dataset_id LowCardinality(String),
  fila_id String,
  orden_de_compra String,
  fecha Date,
  item_descripcion String,
  unidad_fuente String,
  item_clave LowCardinality(String),
  unidad LowCardinality(String),
  precio_unitario_cop Int64,
  cantidad Float64,
  entidad String,
  departamento String,
  cargado_en DateTime DEFAULT now()
)
ENGINE = ReplacingMergeTree(cargado_en)
ORDER BY (dataset_id, fila_id, item_clave)`;

/**
 * Bandas por (ítem, unidad). Regla de atípicos: cercas de Tukey con números
 * enteros. Con q1 y q3 de todas las filas, se descarta lo que cae fuera de
 * [q1 − 1,5·(q3 − q1), q3 + 1,5·(q3 − q1)]; las bandas se calculan con lo que
 * queda. Los cuantiles son exactos y sin interpolar: el valor observado en la
 * posición ⌊q·n⌋ de la lista ordenada (quantileExact).
 */
const VISTA_BANDAS = `
CREATE OR REPLACE VIEW ${BASE_CLICKHOUSE}.bandas_precio AS
WITH cercas AS (
  SELECT
    item_clave,
    unidad,
    quantileExact(0.25)(precio_unitario_cop) AS q1,
    quantileExact(0.75)(precio_unitario_cop) AS q3,
    count() AS n_total
  FROM ${BASE_CLICKHOUSE}.compras_items FINAL
  WHERE unidad != '' AND precio_unitario_cop > 0
  GROUP BY item_clave, unidad
)
SELECT
  t.dataset_id AS dataset_id,
  t.item_clave AS item_clave,
  t.unidad AS unidad,
  count() AS n,
  any(c.n_total) - count() AS descartadas,
  quantileExact(0.25)(t.precio_unitario_cop) AS p25_cop,
  quantileExact(0.5)(t.precio_unitario_cop) AS mediana_cop,
  quantileExact(0.75)(t.precio_unitario_cop) AS p75_cop,
  min(t.fecha) AS desde,
  max(t.fecha) AS hasta
FROM ${BASE_CLICKHOUSE}.compras_items AS t FINAL
INNER JOIN cercas AS c ON t.item_clave = c.item_clave AND t.unidad = c.unidad
WHERE t.unidad != ''
  AND t.precio_unitario_cop > 0
  AND t.precio_unitario_cop >= c.q1 - intDiv(3 * (c.q3 - c.q1), 2)
  AND t.precio_unitario_cop <= c.q3 + intDiv(3 * (c.q3 - c.q1), 2)
GROUP BY t.dataset_id, t.item_clave, t.unidad`;

/** Crea la base, la tabla cruda y la vista de bandas. Se puede repetir. */
export async function prepararClickHouse(): Promise<void> {
  await consultarClickHouse(`CREATE DATABASE IF NOT EXISTS ${BASE_CLICKHOUSE}`);
  await consultarClickHouse(TABLA_CRUDA);
  await consultarClickHouse(VISTA_BANDAS);
}

export interface FilaCompra {
  dataset_id: string;
  fila_id: string;
  orden_de_compra: string;
  fecha: string;
  item_descripcion: string;
  unidad_fuente: string;
  item_clave: string;
  unidad: string;
  /** Pesos enteros como texto: ClickHouse lo lee como Int64 sin pasar por flotante. */
  precio_unitario_cop: string;
  cantidad: number;
  entidad: string;
  departamento: string;
}

/**
 * Inserta filas. La tabla reemplaza por (dataset, fila, ítem), así que volver a
 * cargar no duplica: OPTIMIZE ... FINAL fusiona en el acto y las lecturas usan FINAL.
 */
export async function insertarCompras(filas: FilaCompra[]): Promise<void> {
  if (filas.length === 0) {
    return;
  }
  const cuerpo = filas.map((fila) => JSON.stringify(fila)).join("\n");
  await consultarClickHouse(
    `INSERT INTO ${BASE_CLICKHOUSE}.compras_items FORMAT JSONEachRow`,
    cuerpo,
  );
  await consultarClickHouse(
    `OPTIMIZE TABLE ${BASE_CLICKHOUSE}.compras_items FINAL`,
  );
}

export interface BandaClickHouse {
  dataset_id: string;
  item_clave: string;
  unidad: string;
  n: string;
  descartadas: string;
  p25_cop: string;
  mediana_cop: string;
  p75_cop: string;
  desde: string;
  hasta: string;
}

export async function leerBandasClickHouse(): Promise<BandaClickHouse[]> {
  return filasClickHouse<BandaClickHouse>(
    `SELECT * FROM ${BASE_CLICKHOUSE}.bandas_precio ORDER BY item_clave, unidad SETTINGS output_format_json_quote_64bit_integers = 1`,
  );
}

export async function contarComprasClickHouse(): Promise<
  { item_clave: string; unidad: string; filas: string }[]
> {
  return filasClickHouse(
    `SELECT item_clave, unidad, count() AS filas FROM ${BASE_CLICKHOUSE}.compras_items FINAL GROUP BY item_clave, unidad ORDER BY item_clave, unidad SETTINGS output_format_json_quote_64bit_integers = 1`,
  );
}
