import { expect, test } from "bun:test";
import { DIVIPOLA } from "@control-vivo/ontology";
import { construirNecesidad, limitarLlamadas } from "./necesidad";

// Forma de las respuestas de Croma con cifras inventadas. Solo los códigos
// geográficos son del catálogo, para probar el cruce sin depender del nombre.
const censo = {
  territory_code: "05001",
  territory_name: "Municipio de ejemplo",
  population: { total: 123 },
  households: 39,
  dwellings: { total: 41 },
  services: { no_water: 0, no_electricity: 3 },
};
const pobreza = { territory_code: "05002", ipm: 21.5, ipm_rural: null };

function pagina(results: unknown[], total = results.length, total_pages = 1) {
  return { data: { results, total, total_pages, total_is_exact: true } };
}

test("consulta una vez por departamento y fuente, pagina y une por DIVIPOLA con ceros y nulos", async () => {
  const cliente = limitarLlamadas(async (ruta, filtros) => {
    expect(filtros.territory_code).toBe("05");
    expect(filtros.per_page).toBe(500);
    if (ruta === "/co/dane/census-municipalities/v1") {
      return pagina(
        [
          filtros.page === 1
            ? censo
            : { ...censo, territory_code: "05002", households: 12 },
        ],
        2,
        2,
      );
    }
    return pagina([
      pobreza,
      { territory_code: "05001", ipm: 0, ipm_rural: 1.2 },
    ]);
  });
  const r = await construirNecesidad(
    [{ divipola: "05002" }, { divipola: "05001" }],
    cliente.consultar,
  );
  expect(cliente.llamadas).toBe(3);
  expect(r.municipios.map((m) => m.codigo)).toEqual(
    DIVIPOLA.filter((m) => m.codigoDepartamento === "05").map((m) => m.codigo),
  );
  expect(r.municipios[0]).toEqual({
    codigo: "05001",
    nombre: "MEDELLÍN",
    departamento: "ANTIOQUIA",
    poblacion: 123,
    hogares: 39,
    viviendas: 41,
    viviendasSinAcueducto: 0,
    viviendasSinEnergia: 3,
    ipm: 0,
    ipmRural: 1.2,
  });
  expect(r.municipios[1]).toMatchObject({
    codigo: "05002",
    hogares: 12,
    ipm: 21.5,
    ipmRural: null,
  });
  expect(r.municipios[2]).toMatchObject({ poblacion: null, ipm: null });
  expect(r.fuente.extraidoEn).toMatch(/^\d{4}-\d\d-\d\dT/);
});

test("rechaza filtros ignorados, duplicados, conteos parciales y códigos desconocidos", async () => {
  for (const respuesta of [
    pagina([{ ...censo, territory_code: "11001" }]),
    pagina([censo, censo]),
    pagina([censo], 2),
    { data: { ...pagina([censo]).data, total_is_exact: false } },
  ]) {
    await expect(
      construirNecesidad([{ divipola: "05001" }], async () => respuesta),
    ).rejects.toThrow();
  }
  const cliente = limitarLlamadas(async () => pagina([censo]));
  await expect(
    construirNecesidad([{ divipola: "99999" }], cliente.consultar),
  ).rejects.toThrow("DIVIPOLA");
  expect(cliente.llamadas).toBe(0);
});

test("el límite cuenta intentos y detiene la siguiente llamada antes del envío", async () => {
  let envios = 0;
  const cliente = limitarLlamadas(async () => {
    envios++;
    if (envios === 1) throw new Error("sin respuesta");
    return pagina([pobreza]);
  });
  const consultar = () =>
    cliente.consultar("/co/dane/municipal-ipm/v1", {
      territory_code: "05",
      per_page: 500,
      page: 1,
    });
  await expect(consultar()).rejects.toThrow("sin respuesta");
  for (let i = 1; i < 80; i++) await consultar();
  expect(consultar).toThrow("límite");
  expect(envios).toBe(80);
  expect(cliente.llamadas).toBe(80);
});

test("cada municipio del corte tiene una ficha DIVIPOLA con año y unidad del IPM", async () => {
  const territorio: { divipola: string }[] = await Bun.file(
    "public/datos/sismo/territorio.json",
  ).json();
  const necesidad = await Bun.file("public/datos/sismo/necesidad.json").json();
  const codigos = new Set(
    necesidad.municipios.map((m: { codigo: string }) => m.codigo),
  );
  expect(codigos.size).toBe(necesidad.municipios.length);
  for (const { divipola } of territorio)
    expect(codigos.has(divipola)).toBe(true);
  expect(necesidad.fuente.anoIpm).toBe(2018);
  expect(necesidad.limites.join(" ")).toContain("0 a 100");
});
