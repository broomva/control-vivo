import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import { estadoAgente } from "../lib/estado";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
  resolverTurnoIdEnSesion,
} from "../lib/permisos-sesion";
import type { SnapshotTablero } from "../lib/simulacion";
import { registrarResultadoHerramienta } from "../lib/turno-herramientas";

function crearHerramienta(turnoId?: string) {
  return defineTool({
    description:
      "Consulta el tablero vigente de Control Vivo (GET /api/lecturas/tablero): total comprometido, rubros con topes dinámicos recalculados en COP enteros, saldos apartada/contratada/pagada, cupo disponible, sin respaldo y conteo de alertas abiertas.",
    inputSchema: z.object({}),
    async execute() {
      const respuesta = await leerLectura<SnapshotTablero>(
        "/api/lecturas/tablero",
      );
      if (respuesta.ok && respuesta.datos) {
        const tablero = respuesta.datos;
        estadoAgente.update((actual) => ({
          ...actual,
          ultimoTablero: tablero,
        }));
      }
      const salida = {
        ...respuesta,
        enlaceMesa: enlaceMesa("inicio"),
      };
      registrarResultadoHerramienta(turnoId, salida);
      return salida;
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_tablero",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? crearHerramienta(resolverTurnoIdEnSesion(ctx.session.auth.current))
    : null,
);
