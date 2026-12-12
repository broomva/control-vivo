/**
 * Precios de referencia para el control de sobrecosto. Aquí solo lo que usa
 * el camino del dinero y la interfaz: lecturas en PostgreSQL y la
 * normalización del concepto. La carga desde ClickHouse vive en `cargar.ts` y
 * `clickhouse.ts`, y la llaman los scripts de `scripts/precios/`.
 */
export {
  ITEMS_REFERENCIA,
  type ItemReferencia,
  normalizarItem,
  normalizarUnidad,
} from "./catalogo";
export { buscarBanda, listarBandas } from "./lecturas";
