/**
 * Enlaces del agente: pares cerrados `(kind, key)` que arma el servidor con
 * sus propias claves. La URL final sale de la base configurada del servidor;
 * nada de lo que llega en la petición entra en una ruta.
 */
import { enlaceVista } from "@/lib/vista";

export const TIPOS_ENLACE_AGENTE = [
  "vista",
  "vista_rubro",
  "atlas",
  "atlas_territorio",
  "mesa",
  "mesa_acciones",
  "mesa_alertas",
] as const;

export type TipoEnlaceAgente = (typeof TIPOS_ENLACE_AGENTE)[number];

export interface EnlaceAgente {
  kind: TipoEnlaceAgente;
  /** Una clave pública que el servidor construyó (rubro), o null. */
  key: string | null;
}

/** La ruta de un enlace, sin la base. */
function ruta(enlace: EnlaceAgente): string {
  switch (enlace.kind) {
    case "vista":
      return "/vista#vista";
    case "vista_rubro":
      return enlaceVista({ rubro: enlace.key ?? undefined });
    case "atlas":
      return "/atlas";
    case "atlas_territorio":
      return "/atlas?vista=territorio";
    case "mesa":
      return "/mesa";
    case "mesa_acciones":
      return "/mesa/acciones";
    case "mesa_alertas":
      return "/mesa/alertas";
  }
}

/** La base debe ser una URL http(s) absoluta; si no, no se arma ningún enlace. */
export function baseValida(urlBase: string): URL {
  const base = new URL(urlBase);
  if (base.protocol !== "https:" && base.protocol !== "http:") {
    throw new Error("La URL base del agente debe ser http o https.");
  }
  return base;
}

export function urlDeEnlace(urlBase: string, enlace: EnlaceAgente): string {
  return new URL(ruta(enlace), baseValida(urlBase)).toString();
}
