import { urlBaseControlVivo } from "./cliente";

/**
 * Constructor único de enlaces públicos y autenticados para el agente.
 *
 * Los enlaces públicos pasan todos por `enlacePublico(vista, params, env)` para
 * que, cuando aterrice la vista de donantes en `/` con filtros contextuales
 * (aportante, rubro, estado), baste ajustar el mapa `PARAMETROS_VISTA_INICIO`
 * en este único archivo.
 */

export type VistaPublica =
  | "inicio"
  | "constancia"
  | "seguimiento"
  | "atlas"
  | "atlas_flujo"
  | "atlas_territorio"
  | "atlas_proveedores";

export interface ParametrosEnlacePublico {
  /** Identificador del aportante para constancia, seguimiento o filtro en `/`. */
  actorId?: string;
  /** Código o id de rubro para filtro contextual en `/`. */
  rubro?: string;
  /** Estado del dinero o ejecución para filtro contextual en `/`. */
  estado?: string;
}

/**
 * Mapa único de nombres de parámetros de consulta en `/` (vista ciudadana y de
 * donantes). Ajustar aquí cuando el carril de `/` fije sus nombres finales.
 */
export const PARAMETROS_VISTA_INICIO = {
  actorId: "aportante",
  rubro: "rubro",
  estado: "estado",
} as const;

export function enlacePublico(
  vista: VistaPublica,
  params: ParametrosEnlacePublico = {},
  env: Record<string, string | undefined> = process.env,
): string {
  const base = urlBaseControlVivo(env);

  switch (vista) {
    case "inicio": {
      const consulta = new URLSearchParams();
      const actorId = params.actorId?.trim();
      const rubro = params.rubro?.trim();
      const estado = params.estado?.trim();
      if (actorId) consulta.set(PARAMETROS_VISTA_INICIO.actorId, actorId);
      if (rubro) consulta.set(PARAMETROS_VISTA_INICIO.rubro, rubro);
      if (estado) consulta.set(PARAMETROS_VISTA_INICIO.estado, estado);
      const qs = consulta.toString();
      return qs ? `${base}/?${qs}` : `${base}/`;
    }
    case "constancia": {
      const actorId = params.actorId?.trim();
      return actorId
        ? `${base}/constancia/${encodeURIComponent(actorId)}`
        : `${base}/`;
    }
    case "seguimiento": {
      const actorId = params.actorId?.trim();
      return actorId
        ? `${base}/constancia/${encodeURIComponent(actorId)}/seguimiento`
        : `${base}/`;
    }
    case "atlas":
      return `${base}/atlas`;
    case "atlas_flujo":
      return `${base}/atlas?vista=flujo`;
    case "atlas_territorio":
      return `${base}/atlas?vista=territorio`;
    case "atlas_proveedores":
      return `${base}/atlas?vista=proveedores`;
  }
}

export type VistaMesa = "inicio" | "alertas" | "acciones" | "espina" | "atlas";

export function enlaceMesa(
  vista: VistaMesa,
  env: Record<string, string | undefined> = process.env,
): string {
  const base = urlBaseControlVivo(env);
  switch (vista) {
    case "inicio":
      return `${base}/mesa`;
    case "alertas":
      return `${base}/mesa/alertas`;
    case "acciones":
      return `${base}/mesa/acciones`;
    case "espina":
      return `${base}/mesa/espina`;
    case "atlas":
      return `${base}/mesa/atlas`;
  }
}
