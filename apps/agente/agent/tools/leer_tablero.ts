import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import { estadoAgente } from "../lib/estado";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import { registrarVistaEnTurno } from "../lib/registro-enlaces-turno";
import type { SnapshotTablero } from "../lib/simulacion";

function crearHerramienta(principalId?: string) {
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
        registrarVistaEnTurno(principalId, { kind: "mesa", key: null });
      }
      return {
        ...respuesta,
        enlaceMesa: enlaceMesa("inicio"),
      };
    },
  });
}

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "leer_tablero",
    resolverAlcanceSesion(ctx.session.auth.current),
  )
    ? crearHerramienta(ctx.session.auth.current?.principalId)
    : null,
);
