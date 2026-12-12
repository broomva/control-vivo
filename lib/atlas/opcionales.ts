import { z } from "zod";
import { mismoCorte } from "./reproduccion";
import type { ContratoSecop } from "./sismo";

const pesos = z.string().regex(/^\d+$/);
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
