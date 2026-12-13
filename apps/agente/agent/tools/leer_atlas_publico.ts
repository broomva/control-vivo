import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import {
  leerAtlasPublico,
  SECCIONES_ATLAS_PUBLICO,
  vistaAtlasParaSeccion,
} from "../lib/atlas-publico";
import { resolverTurnoIdEnSesion } from "../lib/permisos-sesion";
import { obtenerTurno } from "../lib/registro-enlaces-turno";

export default defineDynamic((ctx) => {
  const turnoId = resolverTurnoIdEnSesion(ctx.session.auth.current);
  return defineTool({
    description:
      "Consulta únicamente los datos públicos del Atlas de Control Vivo (`/datos/sismo/*.json`: `meta`, `flujo`, `territorio`, `necesidad`, `proveedores` jurídicos y `contratos` anonimizados). Nunca expone nombres ni documentos de personas naturales ni números de documento.",
    inputSchema: z.object({
      seccion: z
        .enum(SECCIONES_ATLAS_PUBLICO)
        .describe(
          "Sección pública a consultar: `meta`, `flujo`, `territorio`, `necesidad`, `proveedores` o `contratos`.",
        ),
      filtro: z
        .string()
        .trim()
        .min(1)
        .max(120)
        .optional()
        .describe(
          "Texto opcional para filtrar por municipio, departamento o razón social jurídica.",
        ),
      limite: z
        .number()
        .int()
        .min(1)
        .max(25)
        .optional()
        .describe("Máximo de registros a devolver (1 a 25, por defecto 10)."),
    }),
    async execute(input) {
      const resultado = await leerAtlasPublico(input);
      if (resultado.ok) {
        obtenerTurno(turnoId)?.registrarLecturaPublica(
          resultado.datos,
          vistaAtlasParaSeccion(input.seccion),
        );
      }
      return resultado;
    },
  });
});
