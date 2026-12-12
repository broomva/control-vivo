/**
 * bun run db:precios
 *
 * De punta a punta contra los servicios reales:
 *   1. descarga de datos.gov.co las compras de los ítems del catálogo;
 *   2. las carga en ClickHouse (control_vivo.compras_items), sin duplicar;
 *   3. calcula las bandas en ClickHouse (vista control_vivo.bandas_precio);
 *   4. copia las bandas a PostgreSQL (precios_referencia).
 *
 * Requiere la migración 040 aplicada en el esquema de destino.
 *
 * bun run db:precios -- --ensayo
 *   Solo los pasos 0 y 1: descarga y clasifica, sin escribir en ClickHouse
 *   ni en PostgreSQL.
 */
import { MIN_FILAS_REFERENCIA } from "@control-vivo/ontology";
import { cerrarPool, esquema } from "../../src/db";
import { bandaDesdeClickHouse, cargarBandas } from "../../src/precios/cargar";
import {
  DESDE_FECHA,
  FUENTE_TVEC_ITEMS,
  FUENTE_TVEC_ORDENES,
  ITEMS_REFERENCIA,
} from "../../src/precios/catalogo";
import {
  cargarCompras,
  contarComprasClickHouse,
  leerBandasClickHouse,
  prepararClickHouse,
} from "../../src/precios/clickhouse";
import { completarOrdenes, descargarItems, resumirConjunto } from "./fuente";

const ensayo = process.argv.includes("--ensayo");
const inicio = Date.now();
const segundos = () => `${((Date.now() - inicio) / 1000).toFixed(1)} s`;

console.log(
  `0. Fuentes en datos.gov.co, consultadas el ${new Date().toISOString().slice(0, 10)}:`,
);
for (const resumen of [
  await resumirConjunto(
    FUENTE_TVEC_ITEMS.dataset,
    FUENTE_TVEC_ITEMS.url,
    "fecha",
  ),
  await resumirConjunto(
    FUENTE_TVEC_ORDENES.dataset,
    FUENTE_TVEC_ORDENES.url,
    "fecha",
  ),
]) {
  console.log(
    `   ${resumen.dataset}: ${resumen.filas} filas, fechas ${resumen.desde} a ${resumen.hasta}`,
  );
}

console.log(
  `1. Descargando ${ITEMS_REFERENCIA.length} ítems de ${FUENTE_TVEC_ITEMS.dataset} desde ${DESDE_FECHA} …`,
);
const descarga = await descargarItems(ITEMS_REFERENCIA);
for (const [clave, filas] of Object.entries(descarga.descargadas)) {
  const rechazadas = descarga.rechazadas[clave] ?? 0;
  const enUnidad = descarga.filas.filter(
    (f) => f.item_clave === clave && f.unidad !== "",
  ).length;
  console.log(
    `   ${clave.padEnd(18)} ${String(filas).padStart(5)} filas del prefiltro SoQL, ${String(rechazadas).padStart(4)} rechazadas por descripción, ${String(filas - rechazadas).padStart(5)} aceptadas, ${String(enUnidad).padStart(5)} en la unidad de la banda`,
  );
}
console.log(
  `   ${descarga.filas.length} filas legibles, ${descarga.ilegibles} descartadas por precio o fecha ilegible (${segundos()})`,
);
// Una descarga vacía es una falla de la fuente, no "no hay precios".
if (descarga.filas.length === 0) {
  throw new Error(
    "La descarga no trajo filas: no se toca ClickHouse ni PostgreSQL.",
  );
}
if (ensayo) {
  console.log("Ensayo: sin escrituras. Fin.");
  process.exit(0);
}
const completadas = await completarOrdenes(descarga.filas);
console.log(
  `   ${completadas} filas con entidad y departamento del consolidado de órdenes (${segundos()})`,
);

console.log("2. Cargando en ClickHouse control_vivo.compras_items …");
await prepararClickHouse();
await cargarCompras(FUENTE_TVEC_ITEMS.dataset, descarga.filas);
for (const conteo of await contarComprasClickHouse()) {
  console.log(
    `   ${conteo.item_clave.padEnd(18)} ${(conteo.unidad || "(sin banda)").padEnd(11)} ${conteo.filas.padStart(5)} filas en ClickHouse`,
  );
}

console.log("3. Bandas calculadas en ClickHouse (cercas de Tukey) …");
const bandas = (await leerBandasClickHouse())
  .filter((fila) => fila.dataset_id === FUENTE_TVEC_ITEMS.dataset)
  .map((fila) => bandaDesdeClickHouse(fila, FUENTE_TVEC_ITEMS.nombre));
for (const b of bandas) {
  const aviso =
    b.n < MIN_FILAS_REFERENCIA
      ? `  (n < ${MIN_FILAS_REFERENCIA}: sin referencia)`
      : "";
  console.log(
    `   ${b.itemClave.padEnd(18)} ${b.unidad.padEnd(7)} n=${String(b.n).padStart(4)} descartadas=${String(b.descartadas).padStart(3)} (crudo ${b.minimoCrudoCop} a ${b.maximoCrudoCop})  p25=${b.p25Cop} mediana=${b.medianaCop} p75=${b.p75Cop}  ${b.desde} a ${b.hasta}${aviso}`,
  );
}

console.log(
  `4. Copiando a PostgreSQL, esquema "${esquema()}", tabla precios_referencia …`,
);
const copiadas = await cargarBandas(FUENTE_TVEC_ITEMS.dataset, bandas);
await cerrarPool();
console.log(`   ${copiadas} bandas copiadas (${segundos()}).`);
