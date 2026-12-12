/**
 * Contra ClickHouse Cloud real, en una base desechable que se borra al final.
 * Sin credenciales (por ejemplo en CI) se salta.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import {
  borrarBaseDePrueba,
  cargarCompras,
  type FilaCompra,
  filasClickHouse,
  leerBandasClickHouse,
  prepararClickHouse,
} from "./clickhouse";

const hayClickHouse = Boolean(
  process.env.CLICKHOUSE_URL &&
    process.env.CLICKHOUSE_USER &&
    process.env.CLICKHOUSE_PASSWORD,
);
/** Cada viaje a ClickHouse Cloud tarda; el límite de 5 s de bun no alcanza. */
const PLAZO_MS = 120_000;
const base = `control_vivo_test_${randomBytes(6).toString("hex")}`;

function filas(dataset: string, precios: number[]): FilaCompra[] {
  return precios.map((precio, i) => ({
    dataset_id: dataset,
    fila_id: `fila-${i}`,
    orden_de_compra: String(1000 + i),
    fecha: "2024-01-01",
    item_descripcion: "KIT DE ASEO",
    unidad_fuente: "Unidad",
    item_clave: "kit_aseo",
    unidad: "unidad",
    precio_unitario_cop: String(precio),
    cantidad: 1,
    entidad: "",
    departamento: "",
  }));
}

const conjuntoA = filas("prueba-a", [...Array(9).fill(100), 150]);
const conjuntoB = filas("prueba-b", Array(10).fill(1000));

async function contar(dataset: string): Promise<number> {
  const [fila] = await filasClickHouse<{ n: string }>(
    `SELECT count() AS n FROM ${base}.compras_items FINAL WHERE dataset_id = '${dataset}'`,
  );
  return Number(fila.n);
}

describe.skipIf(!hayClickHouse)(
  "bandas en ClickHouse Cloud (se salta sin CLICKHOUSE_URL, CLICKHOUSE_USER y CLICKHOUSE_PASSWORD)",
  () => {
    beforeAll(async () => {
      await prepararClickHouse(base);
    }, PLAZO_MS);

    afterAll(async () => {
      await borrarBaseDePrueba(base);
    }, PLAZO_MS);

    test(
      "las cercas se calculan por conjunto, no mezclando fuentes",
      async () => {
        await cargarCompras("prueba-a", conjuntoA, base);
        await cargarCompras("prueba-b", conjuntoB, base);
        const bandas = await leerBandasClickHouse(base);
        const a = bandas.find((b) => b.dataset_id === "prueba-a");
        const b = bandas.find((b) => b.dataset_id === "prueba-b");
        // En A, q1 = q3 = 100: el 150 es atípico dentro de su propio conjunto.
        expect(a).toMatchObject({
          n: "9",
          descartadas: "1",
          mediana_cop: "100",
        });
        expect(b).toMatchObject({
          n: "10",
          descartadas: "0",
          mediana_cop: "1000",
        });
      },
      PLAZO_MS,
    );

    test(
      "una descarga vacía no borra las filas del conjunto",
      async () => {
        const antes = await contar("prueba-a");
        expect(antes).toBeGreaterThan(0);
        await expect(cargarCompras("prueba-a", [], base)).rejects.toThrow();
        expect(await contar("prueba-a")).toBe(antes);
      },
      PLAZO_MS,
    );

    test(
      "recargar un conjunto quita las filas que el filtro ya no trae",
      async () => {
        await cargarCompras("prueba-a", conjuntoA.slice(0, 5), base);
        expect(await contar("prueba-a")).toBe(5);
        expect(await contar("prueba-b")).toBe(10);
      },
      PLAZO_MS,
    );
  },
);
