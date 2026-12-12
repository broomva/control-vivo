import { join } from "node:path";
import { DIVIPOLA, municipioPorCodigo } from "@control-vivo/ontology";
import { z } from "zod";
import {
  serializarDeterminista,
  type TerritorioInstantanea,
} from "./transformar";

const CENSO = "/co/dane/census-municipalities/v1";
const IPM = "/co/dane/municipal-ipm/v1";
const MAX_LLAMADAS = 80;
const conteo = z.int().nonnegative().nullable();
const porcentaje = z.number().min(0).max(100).nullable();
const codigo = z.string().regex(/^\d{5}$/);
const censo = z.object({
  territory_code: codigo,
  population: z.object({ total: conteo }),
  households: conteo,
  dwellings: z.object({ total: conteo }),
  services: z.object({ no_water: conteo, no_electricity: conteo }),
});
const pobreza = z.object({
  territory_code: codigo,
  ipm: porcentaje,
  ipm_rural: porcentaje,
});
type Consulta = (
  ruta: typeof CENSO | typeof IPM,
  filtros: { territory_code: string; per_page: number; page: number },
) => Promise<unknown>;

export function limitarLlamadas(enviar: Consulta) {
  let llamadas = 0;
  const consultar: Consulta = (ruta, filtros) => {
    if (llamadas >= MAX_LLAMADAS)
      throw new Error("Se alcanzó el límite de llamadas a Croma.");
    llamadas++;
    return enviar(ruta, filtros);
  };
  return {
    consultar,
    get llamadas() {
      return llamadas;
    },
  };
}

async function consultarDepartamento<T extends { territory_code: string }>(
  consultar: Consulta,
  ruta: Parameters<Consulta>[0],
  departamento: string,
  esquema: z.ZodType<T>,
) {
  const pagina = z.object({
    data: z.object({
      total: z.int().nonnegative(),
      total_is_exact: z.boolean().optional(),
      total_pages: z.int().nonnegative(),
      results: z.array(esquema),
    }),
  });
  const filas = new Map<string, T>();
  for (let page = 1; ; page++) {
    const respuesta = await consultar(ruta, {
      territory_code: departamento,
      per_page: 500,
      page,
    });
    const { data } = pagina.parse(respuesta);
    if (data.total_is_exact === false || !data.results.length)
      throw new Error(`Consulta incompleta en ${ruta} para ${departamento}`);
    for (const fila of data.results) {
      const codigo = fila.territory_code;
      if (
        municipioPorCodigo(codigo)?.codigoDepartamento !== departamento ||
        filas.has(codigo)
      ) {
        throw new Error(
          `Código DIVIPOLA inesperado o repetido en ${ruta}: ${codigo}`,
        );
      }
      filas.set(codigo, fila);
    }
    if (page >= data.total_pages) {
      if (filas.size !== data.total)
        throw new Error(`Faltan filas en ${ruta} para ${departamento}`);
      return filas;
    }
  }
}

export async function construirNecesidad(
  territorio: Pick<TerritorioInstantanea, "divipola">[],
  consultar: Consulta,
) {
  const departamentos = new Set(
    territorio.map(({ divipola }) => {
      const municipio = municipioPorCodigo(divipola);
      if (!municipio) throw new Error(`DIVIPOLA desconocido: ${divipola}`);
      return municipio.codigoDepartamento;
    }),
  );
  const municipios = [];
  for (const departamento of [...departamentos].sort()) {
    const censados = await consultarDepartamento(
      consultar,
      CENSO,
      departamento,
      censo,
    );
    const indices = await consultarDepartamento(
      consultar,
      IPM,
      departamento,
      pobreza,
    );
    if (import.meta.main)
      console.log(
        `${departamento} · censo ${censados.size}, IPM ${indices.size}`,
      );
    // La división territorial vigente puede incluir municipios nuevos desde 2018.
    for (const m of DIVIPOLA) {
      if (m.codigoDepartamento !== departamento) continue;
      const c = censados.get(m.codigo);
      const i = indices.get(m.codigo);
      municipios.push({
        codigo: m.codigo,
        nombre: m.municipio,
        departamento: m.departamento,
        poblacion: c?.population.total ?? null,
        hogares: c?.households ?? null,
        viviendas: c?.dwellings.total ?? null,
        viviendasSinAcueducto: c?.services.no_water ?? null,
        viviendasSinEnergia: c?.services.no_electricity ?? null,
        ipm: i?.ipm ?? null,
        ipmRural: i?.ipm_rural ?? null,
      });
    }
  }
  return {
    fuente: {
      nombre:
        "DANE · Censo Nacional de Población y Vivienda 2018 e Índice de Pobreza Multidimensional municipal",
      via: "Croma",
      censo: CENSO,
      ipm: IPM,
      anoIpm: 2018,
      extraidoEn: new Date().toISOString(),
    },
    municipios,
    limites: [
      "ipm e ipmRural expresan porcentajes de 0 a 100 del censo de 2018.",
      "El censo de 2018 describe las condiciones previas al sismo. No mide los daños ni las necesidades actuales.",
      "El municipio del contrato es el de la entidad contratante. La obra o la entrega puede ocurrir en otro lugar.",
      "Los valores nulos indican que la fuente no aporta el dato para ese código DIVIPOLA.",
    ],
  };
}

if (import.meta.main) {
  const clave = process.env.CROMA_API_KEY;
  if (!clave) throw new Error("Falta la credencial de Croma.");
  const directorio = join(import.meta.dir, "../../public/datos/sismo");
  const cliente = limitarLlamadas(async (ruta, filtros) => {
    const respuesta = await fetch(`https://api.croma.run${ruta}`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${clave}`,
      },
      body: JSON.stringify(filtros),
    });
    if (!respuesta.ok)
      throw new Error(`Croma devolvió HTTP ${respuesta.status} en ${ruta}`);
    return respuesta.json();
  });
  try {
    const territorio = await Bun.file(
      join(directorio, "territorio.json"),
    ).json();
    const datos = await construirNecesidad(territorio, cliente.consultar);
    await Bun.write(
      join(directorio, "necesidad.json"),
      serializarDeterminista(datos),
    );
    console.log(`${datos.municipios.length} municipios en necesidad.json`);
  } finally {
    console.log(`Llamadas a Croma: ${cliente.llamadas} de ${MAX_LLAMADAS}`);
  }
}
