import { z } from "zod";
import { mismoCorte } from "./reproduccion";
import type { ContratoSecop, Fuente } from "./sismo";

const pesos = z.string().regex(/^\d+$/);
// Un dato de registro opcional dañado no invalida el resto de la ficha.
export const esquemaEmpresa = z.object({
  nit: z.string(),
  nombre: z.string(),
  contratos: z.int().nonnegative(),
  contratosConPagoReportado: z.int().nonnegative().optional(),
  valorCop: pesos,
  pagadoCop: pesos,
  secopRegistradoEn: z.string().nullable(),
  ruesMatriculadoEn: z.string().nullable(),
  ciiu: z.string().nullable(),
  estadoMatricula: z.string().nullable(),
  ultimoAnoRenovado: z.union([z.string(), z.number()]).nullable(),
  notaRegistro: z.string().trim().min(1).optional().catch(undefined),
  senales: z.array(
    z.object({
      codigo: z.string(),
      detalle: z.string(),
      fuente: z.string().optional().catch(undefined),
      fechaFuente: z.iso.date().optional().catch(undefined),
    }),
  ),
});

export function validarProveedores(valor: unknown, fuentes: Fuente[]) {
  const ids = new Set(fuentes.map((f) => f.id));
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((fila) => {
    const empresa = esquemaEmpresa.safeParse(fila);
    if (!empresa.success) return [];
    for (const s of empresa.data.senales) {
      if (s.fuente !== undefined && !ids.has(s.fuente)) delete s.fuente;
    }
    return [empresa.data];
  });
}

const grupo = z.object({ n: z.int().nonnegative(), valorCop: pesos });
const evaluacion = z.object({
  id: z.string(),
  rubro: z.string().nullable(),
  alertas: z.array(z.string()),
});
export const esquemaReproduccion = z.object({
  corteDatos: z.string(),
  motorCommit: z.string().min(1),
  limites: z.array(z.string()),
  porAlerta: z.array(
    grupo.extend({
      codigo: z.string(),
      origen: z.enum(["regla", "dato_no_publico"]),
    }),
  ),
  totales: z.object({
    contratos: z.int().nonnegative(),
    valorCop: pesos,
    permitidos: grupo,
    revision: grupo.extend({ soloPorDatoNoPublico: grupo }),
    bloqueados: grupo,
    noEvaluados: grupo,
  }),
  contratos: z.array(
    z.discriminatedUnion("decision", [
      evaluacion.extend({
        decision: z.enum(["permitido", "revision", "bloqueado"]),
      }),
      evaluacion.extend({
        decision: z.literal("no_evaluado"),
        motivo: z.string(),
        valorCop: pesos,
      }),
    ]),
  ),
});

export const esquemaNecesidad = z.object({
  fuente: z.object({
    nombre: z.string(),
    via: z.string(),
    extraidoEn: z.string(),
  }),
  limites: z.array(z.string()),
  municipios: z.array(
    z.object({
      codigo: z.string(),
      poblacion: z.int().nonnegative().nullable(),
      ipm: z.number().min(0).max(100).nullable(),
      hogares: z.int().nonnegative().nullable(),
      viviendasSinAcueducto: z.int().nonnegative().nullable(),
    }),
  ),
});

export function validarReproduccion(
  valor: unknown,
  corte: string,
  contratos: ContratoSecop[],
) {
  const resultado = esquemaReproduccion.safeParse(valor);
  if (!resultado.success) return;
  const r = resultado.data;
  if (
    !mismoCorte(r, corte, contratos) ||
    r.totales.contratos !== contratos.length
  )
    return;
  return r;
}
