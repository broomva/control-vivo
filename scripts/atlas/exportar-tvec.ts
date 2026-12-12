import { writeFile } from "node:fs/promises";
import { departamento } from "../../lib/atlas/territorio";
import {
  FUENTE_TVEC_ITEMS,
  ITEMS_REFERENCIA,
} from "../../packages/kernel/src/precios/catalogo";
import { filasClickHouse } from "../../packages/kernel/src/precios/clickhouse";

export interface Compra {
  departamento: string;
  item: string;
  compras: number;
  medianaCop: string;
  desde: string;
  hasta: string;
}

// Usa la misma mediana entera observada que las bandas del kernel.
// Agrupar las variantes ortográficas antes de calcularla evita sumar medianas.
export async function exportar(
  consultar = (sql: string) => filasClickHouse<Compra>(sql),
) {
  const filas =
    await consultar(`WITH lower(translateUTF8(trim(c.departamento), 'áéíóúñÁÉÍÓÚÑ', 'aeiounaeioun')) AS clave,
multiIf(clave LIKE '%bogota%', 'bogota', clave LIKE '%san andres%', 'san andres', clave) AS zona
SELECT zona AS departamento,
item_clave AS item, toUInt32(count()) AS compras,
toString(quantileExact(0.5)(precio_unitario_cop)) AS medianaCop,
min(fecha) AS desde, max(fecha) AS hasta
FROM control_vivo.compras_items AS c FINAL
WHERE dataset_id = '${FUENTE_TVEC_ITEMS.dataset}' AND unidad != '' AND precio_unitario_cop > 0
GROUP BY zona, item_clave ORDER BY zona, item_clave`);
  const datos: Compra[] = [];
  for (const fila of filas) {
    const lugar = departamento(fila.departamento);
    if (!lugar || !ITEMS_REFERENCIA.some((i) => i.clave === fila.item))
      continue;
    const { item, compras, medianaCop, desde, hasta } = fila;
    if (datos.some((d) => d.departamento === lugar && d.item === item))
      throw Error("Hay variantes de departamento sin consolidar");
    datos.push({
      departamento: lugar,
      item,
      compras,
      medianaCop,
      desde,
      hasta,
    });
  }
  if (!datos.length) throw Error("Sin compras localizables");
  return { dataset: FUENTE_TVEC_ITEMS.dataset, muestra: false, datos };
}
if (import.meta.main) {
  try {
    await writeFile(
      new URL("../../public/datos/tvec-por-departamento.json", import.meta.url),
      `${JSON.stringify(await exportar(), null, 2)}\n`,
    );
  } catch {
    console.error("No se pudo exportar la referencia TVEC.");
    process.exitCode = 1;
  }
}
