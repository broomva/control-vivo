import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { leerLectura } from "../lib/cliente";
import { enlaceMesa } from "../lib/enlaces";
import { traducirCodigoAlerta } from "../lib/etiquetas-alertas";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

interface ConteoHistorialApi {
  confirmadas: number;
  descartadas: number;
  resueltas: number;
  precisionSuavizada: number;
  precisionPorcentaje: number;
  peso: number;
}

interface AlertaPriorizadaApi {
  id: string;
  eventoId: string | null;
  actionId: string | null;
  nivel: "bloqueo" | "revision" | "aviso";
  codigo: string;
  mensaje: string;
  creadoEn: string;
  proveedorId: string | null;
  proveedorNombre: string | null;
  montoCop: string | null;
  puntaje: number;
  partes: {
    severidadBase: number;
    pesoAprendido: number;
    factorMonto: number;
    montoCop: string | null;
    prior: { a: number; b: number };
    porRegla: ConteoHistorialApi;
    porProveedor: ConteoHistorialApi | null;
  };
  explicacion: string;
}

interface RespuestaPrioridadApi {
  alertas: AlertaPriorizadaApi[];
  total: number;
  devueltas: number;
  limite: number;
  truncado: boolean;
  totalDesenlaces: number;
  prior: { a: number; b: number };
  consultadoEn: string;
}

const LIMITE_DEFECTO = 10;
const LIMITE_MAXIMO = 25;

const herramienta = defineTool({
  description:
    "Consulta las alertas abiertas ordenadas por prioridad aprendida en esta Mesa (GET /api/lecturas/prioridad), combinando severidad base, historial real de confirmaciones y descartes (por regla y por proveedor) y monto en juego. Devuelve las alertas principales con su puntaje, conteos reales y explicación en español llano.",
  inputSchema: z.object({
    nivel: z
      .enum(["aviso", "revision", "bloqueo"])
      .optional()
      .describe("Filtro opcional por nivel de alerta."),
    limite: z
      .number()
      .int()
      .min(1)
      .max(LIMITE_MAXIMO)
      .optional()
      .describe(
        `Cantidad máxima de alertas priorizadas a devolver (entre 1 y ${LIMITE_MAXIMO}, por defecto ${LIMITE_DEFECTO}).`,
      ),
  }),
  async execute(input) {
    const limite = Math.max(
      1,
      Math.min(LIMITE_MAXIMO, input.limite ?? LIMITE_DEFECTO),
    );
    const respuesta = await leerLectura<RespuestaPrioridadApi>(
      "/api/lecturas/prioridad",
      {
        nivel: input.nivel,
        limite: String(limite),
      },
    );
    const enlace = enlaceMesa("alertas");
    if (respuesta.ok && respuesta.datos) {
      const datos = respuesta.datos;
      return {
        ok: true as const,
        status: respuesta.status,
        datos: {
          total: datos.total,
          devueltas: datos.devueltas,
          truncado: datos.truncado,
          totalDesenlaces: datos.totalDesenlaces,
          consultadoEn: datos.consultadoEn,
          alertas: datos.alertas.map((a) => ({
            id: a.id,
            nivel: a.nivel,
            regla: traducirCodigoAlerta(a.codigo),
            mensaje: a.mensaje,
            proveedorNombre: a.proveedorNombre,
            montoCop: a.montoCop,
            puntaje: a.puntaje,
            severidadBase: a.partes.severidadBase,
            pesoAprendido: a.partes.pesoAprendido,
            factorMonto: a.partes.factorMonto,
            porRegla: a.partes.porRegla,
            porProveedor: a.partes.porProveedor,
            explicacion: a.explicacion,
            creadoEn: a.creadoEn,
          })),
        },
        enlaceMesa: enlace,
      };
    }
    return {
      ...respuesta,
      enlaceMesa: enlace,
    };
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "priorizar_alertas",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
  )
    ? herramienta
    : null,
);
