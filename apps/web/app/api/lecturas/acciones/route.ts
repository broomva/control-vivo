import { ACCIONES } from "@control-vivo/ontology";
import { z } from "zod";
import { exigirSesionLectura, respuestaJson } from "../compartido";

/**
 * Descubrimiento en tiempo de ejecución: lista las acciones registradas en la
 * ontología que el rol de la sesión actual puede ejecutar, junto con el
 * esquema JSON de entrada de cada una.
 */
export async function GET(solicitud: Request) {
  const acceso = await exigirSesionLectura(solicitud);
  if ("respuesta" in acceso) {
    return acceso.respuesta;
  }

  const { rol } = acceso.sesion.usuario;
  const permitidas = ACCIONES.filter((accion) =>
    accion.roles.includes(rol),
  ).map((accion) => ({
    id: accion.id,
    titulo: accion.titulo,
    descripcion: accion.descripcion,
    pieza: accion.pieza,
    entradaSchema: z.toJSONSchema(accion.entrada),
  }));

  return respuestaJson({
    workspaceId: acceso.sesion.workspaceId,
    rol,
    total: permitidas.length,
    acciones: permitidas,
    consultadoEn: new Date().toISOString(),
  });
}
