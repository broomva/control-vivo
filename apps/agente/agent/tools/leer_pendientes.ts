import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
  resolverTurnoIdEnSesion,
} from "../lib/permisos-sesion";
import { obtenerTurno } from "../lib/registro-enlaces-turno";

function crearHerramienta(turnoId?: string) {
  return defineTool({
    description:
      "Consulta pendientes operativos (GET /api/lecturas/pendientes): asignaciones abiertas (apartada o contratada) con saldo por pagar y facturas en estado registrada o en_revision. Los nombres pasan por privacidad canónica sin números de documento; el detalle completo está en la Mesa con sesión.",
    inputSchema: z.object({}),
    async execute() {
      const respuesta = await leerLectura("/api/lecturas/pendientes");
      if (respuesta.ok) {
        obtenerTurno(turnoId)?.registrarVista({
          kind: "mesa_acciones",
          key: null,
        });
      }
      return {
        ...respuesta,
        enlaceMesa: enlaceMesa("acciones"),
      };
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_pendientes",
    resolverAlcanceSesion(ctx.session.auth.current),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
