import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  leerAtlasPublico,
  SECCIONES_ATLAS_PUBLICO,
} from "../lib/atlas-publico";

export default defineTool({
  description:
    "Consulta únicamente los datos públicos del Atlas de Control Vivo (`/datos/sismo/*.json`: `meta`, `flujo`, `territorio`, `necesidad`, `proveedores` jurídicos y `contratos` anonimizados) y devuelve los enlaces públicos exactos (`/atlas`, `/atlas?vista=flujo`, `/atlas?vista=territorio`, `/atlas?vista=proveedores`). Nunca expone nombres ni documentos de personas naturales.",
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
        "Texto opcional para filtrar por municipio, departamento, NIT o razón social jurídica.",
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
    return leerAtlasPublico(input);
  },
});
