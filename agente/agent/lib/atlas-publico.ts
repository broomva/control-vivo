import { urlBaseControlVivo } from "./cliente";
import { enlacePublico } from "./enlaces";

const TIMEOUT_PUBLICO_MS = 15_000;

export const SECCIONES_ATLAS_PUBLICO = [
  "meta",
  "flujo",
  "territorio",
  "necesidad",
  "proveedores",
  "contratos",
] as const;

export type SeccionAtlasPublico = (typeof SECCIONES_ATLAS_PUBLICO)[number];

export interface ConsultaAtlasPublico {
  seccion: SeccionAtlasPublico;
  filtro?: string;
  limite?: number;
}

function enlacesPublicos(
  seccion: SeccionAtlasPublico,
  env: Record<string, string | undefined>,
): Record<string, string> {
  const vistaRecomendada =
    seccion === "territorio" || seccion === "necesidad"
      ? enlacePublico("atlas_territorio", {}, env)
      : seccion === "proveedores"
        ? enlacePublico("atlas_proveedores", {}, env)
        : enlacePublico("atlas_flujo", {}, env);
  return {
    inicio: enlacePublico("inicio", {}, env),
    atlas: enlacePublico("atlas", {}, env),
    flujo: enlacePublico("atlas_flujo", {}, env),
    territorio: enlacePublico("atlas_territorio", {}, env),
    proveedores: enlacePublico("atlas_proveedores", {}, env),
    recomendado: vistaRecomendada,
  };
}

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

/**
 * Regla de privacidad (Ley 1581 de 2012): nunca devolver nombres ni documentos
 * de personas naturales; solo mostrar el nombre de un proveedor cuando la
 * lectura lo marca explícitamente como persona jurídica.
 */
function sanearContratoPublico(item: unknown): Record<string, unknown> | null {
  if (!esRegistro(item)) {
    return null;
  }
  const prov = esRegistro(item.proveedor) ? item.proveedor : null;
  const esJuridica = prov?.tipo === "juridica";
  const entidad = esRegistro(item.entidad) ? item.entidad : null;
  return {
    id: item.id ?? null,
    firmadoEn: item.firmadoEn ?? null,
    valorCop: item.valorCop ?? "0",
    facturadoCop: item.facturadoCop ?? "0",
    pagadoCop: item.pagadoCop ?? "0",
    modalidad: item.modalidad ?? null,
    tipoContrato: item.tipoContrato ?? null,
    entidad: entidad
      ? {
          nombre: entidad.nombre ?? null,
          municipio: entidad.municipio ?? null,
          departamento: entidad.departamento ?? null,
        }
      : null,
    proveedor: esJuridica
      ? {
          tipo: "juridica",
          nit: prov?.id ?? null,
          nombre: prov?.nombre ?? null,
        }
      : {
          tipo: "natural",
          nit: null,
          nombre: null,
        },
  };
}

function sanearProveedorPublico(item: unknown): Record<string, unknown> | null {
  if (!esRegistro(item)) {
    return null;
  }
  // En /datos/sismo/proveedores.json solo entran personas jurídicas con NIT.
  const nit = typeof item.nit === "string" ? item.nit.trim() : "";
  const nombre = typeof item.nombre === "string" ? item.nombre.trim() : "";
  if (!nit || !nombre) {
    return null;
  }
  return {
    tipo: "juridica",
    nit,
    nombre,
    ciiu: item.ciiu ?? null,
    estadoMatricula: item.estadoMatricula ?? null,
    contratos: item.contratos ?? 0,
    valorCop: item.valorCop ?? "0",
    pagadoCop: item.pagadoCop ?? "0",
    senales: Array.isArray(item.senales) ? item.senales : [],
  };
}

/**
 * Lee exclusivamente las instantáneas públicas servidas por Control Vivo bajo
 * `/datos/sismo/*.json` sin enviar ningún token de autenticación.
 */
export async function leerAtlasPublico(
  consulta: ConsultaAtlasPublico,
  opciones: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  } = {},
) {
  const env = opciones.env ?? process.env;
  const fetchFn = opciones.fetchImpl ?? globalThis.fetch;
  const base = urlBaseControlVivo(env);
  const url = `${base}/datos/sismo/${consulta.seccion}.json`;
  const enlaces = enlacesPublicos(consulta.seccion, env);
  const limite = Math.min(Math.max(consulta.limite ?? 10, 1), 25);
  const filtro = consulta.filtro?.trim().toLowerCase() || null;

  try {
    const resp = await fetchFn(url, {
      method: "GET",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_PUBLICO_MS),
    });
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        seccion: consulta.seccion,
        enlaces,
        error: `No se pudo leer la instantánea pública ${consulta.seccion} (HTTP ${resp.status}).`,
      };
    }

    const datos = (await resp.json()) as unknown;

    if (!Array.isArray(datos)) {
      return {
        ok: true,
        status: resp.status,
        seccion: consulta.seccion,
        enlaces,
        datos,
      };
    }

    const saneados =
      consulta.seccion === "contratos"
        ? datos
            .map(sanearContratoPublico)
            .filter((x): x is Record<string, unknown> => x !== null)
        : consulta.seccion === "proveedores"
          ? datos
              .map(sanearProveedorPublico)
              .filter((x): x is Record<string, unknown> => x !== null)
          : datos;

    const filtrados = filtro
      ? saneados.filter((fila) =>
          JSON.stringify(fila).toLowerCase().includes(filtro),
        )
      : saneados;

    return {
      ok: true,
      status: resp.status,
      seccion: consulta.seccion,
      totalRegistros: filtrados.length,
      mostrados: Math.min(filtrados.length, limite),
      enlaces,
      datos: filtrados.slice(0, limite),
    };
  } catch {
    return {
      ok: false,
      status: 0,
      seccion: consulta.seccion,
      enlaces,
      error: `No se pudo conectar con los datos públicos de Control Vivo (${consulta.seccion}).`,
    };
  }
}
