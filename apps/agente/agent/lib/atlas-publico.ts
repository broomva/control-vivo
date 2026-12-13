import { urlBaseControlVivo } from "./cliente";
import { enlacePublicoEstatico, type ParEnlace } from "./enlaces";

const TIMEOUT_PUBLICO_MS = 15_000;
const ETIQUETA_PERSONAS_NATURALES = "Personas naturales";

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

export function vistaAtlasParaSeccion(seccion: SeccionAtlasPublico): ParEnlace {
  if (seccion === "territorio" || seccion === "necesidad") {
    return { kind: "atlas_territorio", key: null };
  }
  if (seccion === "proveedores") {
    return { kind: "atlas_proveedores", key: null };
  }
  return { kind: "atlas_flujo", key: null };
}

function enlacesPublicos(
  seccion: SeccionAtlasPublico,
  env: Record<string, string | undefined>,
): Record<string, string> {
  const vista = vistaAtlasParaSeccion(seccion).kind as
    | "atlas_flujo"
    | "atlas_territorio"
    | "atlas_proveedores";
  return {
    inicio: enlacePublicoEstatico("inicio", env),
    atlas: enlacePublicoEstatico("atlas", env),
    flujo: enlacePublicoEstatico("atlas_flujo", env),
    territorio: enlacePublicoEstatico("atlas_territorio", env),
    proveedores: enlacePublicoEstatico("atlas_proveedores", env),
    recomendado: enlacePublicoEstatico(vista, env),
  };
}

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

/**
 * Regla de privacidad (Class D / Ley 1581 de 2012): falla cerrada.
 * Solo expone el nombre del proveedor cuando existe una declaración explícita
 * `tipo === "juridica"` (o `esPersonaJuridica === true` emitido por el servidor
 * vía `partePublica`). Nunca devuelve números de documento (`nit`, cédula) ni
 * nombres cuando falta el marcador explícito de persona jurídica.
 */
function esPersonaJuridicaExplicita(item: Record<string, unknown>): boolean {
  return item.tipo === "juridica" || item.esPersonaJuridica === true;
}

function sanearContratoPublico(item: unknown): Record<string, unknown> | null {
  if (!esRegistro(item)) {
    return null;
  }
  const prov = esRegistro(item.proveedor) ? item.proveedor : null;
  const esJuridica = prov !== null && esPersonaJuridicaExplicita(prov);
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
          nombre: typeof prov.nombre === "string" ? prov.nombre : null,
        }
      : {
          tipo: "natural",
          nombre: ETIQUETA_PERSONAS_NATURALES,
        },
  };
}

function sanearProveedorPublico(item: unknown): Record<string, unknown> | null {
  if (!esRegistro(item)) {
    return null;
  }
  // Falla cerrada: si falta la marca explícita de persona jurídica, anonimiza
  // y jamás expone el nombre ni ningún número de documento (NIT/cédula).
  const esJuridica = esPersonaJuridicaExplicita(item);
  const nombreRaw = typeof item.nombre === "string" ? item.nombre.trim() : "";
  return {
    tipo: esJuridica ? "juridica" : "natural",
    nombre: esJuridica && nombreRaw ? nombreRaw : ETIQUETA_PERSONAS_NATURALES,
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
