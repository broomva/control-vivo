import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { instantanea } from "@/lib/atlas/instantanea";
import meta from "@/public/datos/sismo/meta.json";
import informe from "@/public/datos/sismo/reproduccion.json";
import { compradores, embudo } from "./indicadores";

test("el embudo suma los contratos del corte y cuadra con meta.json", async () => {
  const datos = await instantanea((archivo) =>
    readFile(
      join(import.meta.dir, "../../public/datos/sismo", `${archivo}.json`),
      "utf8",
    ),
  );
  if (!datos) throw new Error("Falta el corte publicado");
  const entidades = compradores(datos.contratos);
  expect(entidades).toHaveLength(meta.totales.entidades);
  const porNombre = (a: { nombre: string }, b: { nombre: string }) =>
    a.nombre.localeCompare(b.nombre, "es");
  expect(entidades.sort(porNombre)).toEqual(
    informe.porEntidad
      .map(({ nit, nombre, valorCop }) => ({ nit, nombre, valorCop }))
      .sort(porNombre),
  );
  const etapas = embudo(datos.contratos);
  const { valorCop, facturadoCop, pagadoCop } = meta.totales;
  expect(etapas.map((e) => e.valor)).toEqual([
    valorCop,
    facturadoCop,
    pagadoCop,
  ]);
  const fila = {
    ...datos.contratos[0],
    valorCop: "400",
    facturadoCop: "300",
    pagadoCop: "0",
  };
  expect(embudo([fila]).map((e) => e.porcentaje)).toEqual([10000, 7500, 0]);
  expect(embudo([{ ...fila, pagoDisponible: false }])[2].valor).toBeNull();
  expect(embudo([{ ...fila, valorCop: "0" }])[1].porcentaje).toBeNull();
});
