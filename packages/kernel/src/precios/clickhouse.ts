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
 * cuerpo (para INSERT ... FORMAT JSONEachRow). `parametros` llena los
 * marcadores {nombre:Tipo} de la sentencia.
 */
export async function consultarClickHouse(
  sql: string,
  datos?: string,
  parametros: Record<string, string> = {},
): Promise<string> {
  const { url, usuario, clave } = credenciales();
  const destino = new URL(url);
  if (datos !== undefined) {
    destino.searchParams.set("query", sql);
  }
  // Valores por parámetro ({nombre:Tipo}), nunca pegados al SQL.
  for (const [nombre, valor] of Object.entries(parametros)) {
    destino.searchParams.set(`param_${nombre}`, valor);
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

function validarBase(base: string): string {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(base)) {
    throw new Error(`Nombre de base inválido: ${base}`);
  }
  return base;
}

/** Tabla cruda: una fila por ítem de orden de compra, tal como vino. */
const tablaCruda = (base: string) => `
CREATE TABLE IF NOT EXISTS ${base}.compras_items (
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
 * Bandas por (conjunto, ítem, unidad). Regla de atípicos: cercas de Tukey con
 * números enteros. Con q1 y q3 de todas las filas del mismo conjunto, ítem y
 * unidad, se descarta lo que cae fuera de [q1 − 1,5·(q3 − q1), q3 + 1,5·(q3 − q1)];
 * las bandas se calculan con lo que queda. Los cuantiles son exactos y sin
 * interpolar: el valor observado en la posición ⌊q·n⌋ de la lista ordenada
 * (quantileExact).
 */
const vistaBandas = (base: string) => `
CREATE OR REPLACE VIEW ${base}.bandas_precio AS
WITH cercas AS (
  SELECT
    dataset_id,
    item_clave,
    unidad,
    quantileExact(0.25)(precio_unitario_cop) AS q1,
    quantileExact(0.75)(precio_unitario_cop) AS q3,
    count() AS n_total,
    min(precio_unitario_cop) AS minimo_crudo,
    max(precio_unitario_cop) AS maximo_crudo
  FROM ${base}.compras_items FINAL
  WHERE unidad != '' AND precio_unitario_cop > 0
  GROUP BY dataset_id, item_clave, unidad
)
SELECT
  t.dataset_id AS dataset_id,
  t.item_clave AS item_clave,
  t.unidad AS unidad,
  count() AS n,
  any(c.n_total) - count() AS descartadas,
  any(c.minimo_crudo) AS minimo_crudo,
  any(c.maximo_crudo) AS maximo_crudo,
  quantileExact(0.25)(t.precio_unitario_cop) AS p25_cop,
  quantileExact(0.5)(t.precio_unitario_cop) AS mediana_cop,
  quantileExact(0.75)(t.precio_unitario_cop) AS p75_cop,
  min(t.fecha) AS desde,
  max(t.fecha) AS hasta
FROM ${base}.compras_items AS t FINAL
INNER JOIN cercas AS c
  ON t.dataset_id = c.dataset_id AND t.item_clave = c.item_clave AND t.unidad = c.unidad
WHERE t.unidad != ''
  AND t.precio_unitario_cop > 0
  AND t.precio_unitario_cop >= c.q1 - intDiv(3 * (c.q3 - c.q1), 2)
  AND t.precio_unitario_cop <= c.q3 + intDiv(3 * (c.q3 - c.q1), 2)
GROUP BY t.dataset_id, t.item_clave, t.unidad`;

/** Crea la base, la tabla cruda y la vista de bandas. Se puede repetir. */
export async function prepararClickHouse(
  base = BASE_CLICKHOUSE,
): Promise<void> {
  validarBase(base);
  await consultarClickHouse(`CREATE DATABASE IF NOT EXISTS ${base}`);
  await consultarClickHouse(tablaCruda(base));
  await consultarClickHouse(vistaBandas(base));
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
 * Reemplaza las filas de un conjunto por las de esta descarga: primero borra
 * las del conjunto (de forma síncrona) y luego inserta. Así una fila que un
 * filtro más estricto ya no trae no sigue pesando en las bandas. Las de otros
 * conjuntos no se tocan. Mientras tanto PostgreSQL conserva las bandas
 * anteriores: el camino del dinero no depende de esta carga.
 */
export async function cargarCompras(
  datasetId: string,
  filas: FilaCompra[],
  base = BASE_CLICKHOUSE,
): Promise<void> {
  validarBase(base);
  if (filas.some((fila) => fila.dataset_id !== datasetId)) {
    throw new Error(`Hay filas que no son del conjunto ${datasetId}`);
  }
  // Una descarga vacía no reemplaza nada: se rechaza antes de borrar.
  if (filas.length === 0) {
    throw new Error(
      `Descarga vacía de ${datasetId}: no se borran las filas vigentes`,
    );
  }
  await consultarClickHouse(
    `ALTER TABLE ${base}.compras_items DELETE WHERE dataset_id = {dataset:String} SETTINGS mutations_sync = 2`,
    undefined,
    { dataset: datasetId },
  );
  const cuerpo = filas.map((fila) => JSON.stringify(fila)).join("\n");
  await consultarClickHouse(
    `INSERT INTO ${base}.compras_items FORMAT JSONEachRow`,
    cuerpo,
  );
  await consultarClickHouse(`OPTIMIZE TABLE ${base}.compras_items FINAL`);
}

export interface BandaClickHouse {
  dataset_id: string;
  item_clave: string;
  unidad: string;
  n: string;
  descartadas: string;
  minimo_crudo: string;
  maximo_crudo: string;
  p25_cop: string;
  mediana_cop: string;
  p75_cop: string;
  desde: string;
  hasta: string;
}

export async function leerBandasClickHouse(
  base = BASE_CLICKHOUSE,
): Promise<BandaClickHouse[]> {
  validarBase(base);
  return filasClickHouse<BandaClickHouse>(
    `SELECT * FROM ${base}.bandas_precio ORDER BY dataset_id, item_clave, unidad SETTINGS output_format_json_quote_64bit_integers = 1`,
  );
}

export async function contarComprasClickHouse(
  base = BASE_CLICKHOUSE,
): Promise<{ item_clave: string; unidad: string; filas: string }[]> {
  validarBase(base);
  return filasClickHouse(
    `SELECT item_clave, unidad, count() AS filas FROM ${base}.compras_items FINAL GROUP BY item_clave, unidad ORDER BY item_clave, unidad SETTINGS output_format_json_quote_64bit_integers = 1`,
  );
}

/** Borra una base de pruebas. Se niega a tocar cualquier otra. */
export async function borrarBaseDePrueba(base: string): Promise<void> {
  if (!/^control_vivo_test_[a-z0-9]{1,40}$/.test(base)) {
    throw new Error(`Solo se borran bases de prueba: ${base}`);
  }
  await consultarClickHouse(`DROP DATABASE IF EXISTS ${base}`);
}
