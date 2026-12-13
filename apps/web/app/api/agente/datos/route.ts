import {
  leerContratosPublicosAgente,
  leerMunicipiosPublicosAgente,
  leerProveedoresPublicosAgente,
  leerReglasPublicasAgente,
  leerResumenPublicoAgente,
  SECCIONES_DATOS_PUBLICOS,
  type SeccionDatosPublicos,
} from "@/lib/agente/datos-publicos";
import { respuestaError, respuestaJson } from "../../lecturas/compartido";
import { exigirAgente, sinUrlPublica, urlBaseConfigurada } from "../compartido";

/**
 * `GET /api/agente/datos?seccion=resumen|contratos|proveedores|municipios|reglas`
 *
 * Exclusivamente para la credencial de servicio del agente (`exigirAgente`).
 * Expone los datos públicos reales que muestra la web (SECOP, RUES, `reglas.json`
 * y resumen público del espacio operativo si no es DEMO), con nombres pasados por
 * `partePublica` y enlaces cerrados.
 */
export async function GET(solicitud: Request) {
  const acceso = await exigirAgente(solicitud);
  if ("respuesta" in acceso) return acceso.respuesta;

  const urlBase = urlBaseConfigurada();
  if (!urlBase) return sinUrlPublica();

  const { searchParams } = new URL(solicitud.url);
  const seccion = searchParams.get("seccion") ?? "resumen";
  if (!(SECCIONES_DATOS_PUBLICOS as readonly string[]).includes(seccion)) {
    return respuestaError(
      "SECCION_INVALIDA",
      `Sección desconocida. Usa: ${SECCIONES_DATOS_PUBLICOS.join(", ")}.`,
      400,
    );
  }

  const limiteRaw = searchParams.get("limite");
  const limite = limiteRaw ? Number.parseInt(limiteRaw, 10) : undefined;
  const ctx = { urlBase };

  switch (seccion as SeccionDatosPublicos) {
    case "resumen":
      return respuestaJson(
        await leerResumenPublicoAgente(ctx, acceso.workspaceId),
      );
    case "contratos":
      return respuestaJson(
        await leerContratosPublicosAgente(ctx, {
          id: searchParams.get("id") ?? undefined,
          municipio: searchParams.get("municipio") ?? undefined,
          entidad: searchParams.get("entidad") ?? undefined,
          proveedor: searchParams.get("proveedor") ?? undefined,
          modalidad: searchParams.get("modalidad") ?? undefined,
          limite,
        }),
      );
    case "proveedores":
      return respuestaJson(
        await leerProveedoresPublicosAgente(ctx, acceso.workspaceId, {
          consulta: searchParams.get("consulta") ?? undefined,
          limite,
        }),
      );
    case "municipios":
      return respuestaJson(
        await leerMunicipiosPublicosAgente(ctx, {
          consulta: searchParams.get("consulta") ?? undefined,
          divipola: searchParams.get("divipola") ?? undefined,
          limite,
        }),
      );
    case "reglas":
      return respuestaJson(await leerReglasPublicasAgente(ctx));
  }
}
