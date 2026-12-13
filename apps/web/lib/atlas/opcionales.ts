import { z } from "zod";
import { mismoCorte } from "./reproduccion";
import type { ContratoSecop, Fuente } from "./sismo";

const pesos = z.string().regex(/^\d+$/);
// Un dato de registro opcional dañado no invalida el resto de la ficha.
const esquemaSenal = z.object({
  codigo: z.string().trim().min(1),
  detalle: z.string().trim().min(1),
  fuente: z.string().optional().catch(undefined),
  fechaFuente: z.iso.date().optional().catch(undefined),
  tipoFechaFuente: z.enum(["registro", "corte"]).optional().catch(undefined),
});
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
  senales: z.array(esquemaSenal),
});

// Códigos retirados por revisión independiente: la página no los muestra aunque
// la instantánea publicada todavía los traiga.
const CODIGOS_RETIRADOS = new Set([
  "ACTIVIDAD_DISTINTA",
  "MATRICULA_NO_ACTIVA",
  "SIN_RENOVAR",
]);

// Una señal dañada no debe descartar las demás ni al proveedor.
const ficha = esquemaEmpresa.extend({ senales: z.unknown().optional() });
export function validarProveedores(valor: unknown, fuentes: Fuente[]) {
  const ids = new Set(fuentes.map((f) => f.id));
  const descartados = { proveedores: 0, senales: 0 };
  function filas(datos: unknown, campo: keyof typeof descartados): unknown[] {
    if (Array.isArray(datos)) return datos;
    descartados[campo]++;
    return [];
  }
  const empresas = filas(valor, "proveedores").flatMap((fila) => {
    const empresa = ficha.safeParse(fila);
    if (!empresa.success) {
      descartados.proveedores++;
      return [];
    }
    const { senales = [], ...datos } = empresa.data;
    const validas = filas(senales, "senales").flatMap((s) => {
      const resultado = esquemaSenal.safeParse(s);
      if (!resultado.success) {
        descartados.senales++;
        return [];
      }
      const senal = resultado.data;
      if (CODIGOS_RETIRADOS.has(senal.codigo)) return [];
      if (senal.fuente !== undefined && !ids.has(senal.fuente))
        delete senal.fuente;
      return [senal];
    });
    return [{ ...datos, senales: validas }];
  });
  if (descartados.proveedores || descartados.senales)
    console.warn("Atlas · registros descartados", descartados);
  return empresas;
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
  facturacionSecop: z
    .object({
      facturas: z.int().nonnegative(),
      facturasSinCufe: z.int().nonnegative(),
      facturasConValor: z.int().nonnegative(),
      facturadoCop: pesos,
      contratosConFactura: z.int().nonnegative(),
      pagos: z.int().nonnegative(),
      pagosPagados: z.int().nonnegative(),
      pagadoCop: pesos,
      pagosPlaneados: z.int().nonnegative(),
      planeadoCop: pesos,
      pagosPendientesRegistro: z.int().nonnegative(),
      pagosRechazados: z.int().nonnegative(),
      contratosConPago: z.int().nonnegative(),
      alertas: z.int().nonnegative(),
      porAlerta: z.array(
        z.object({
          codigo: z.string(),
          nivel: z.enum(["bloqueo", "revision", "aviso"]),
          n: z.int().nonnegative(),
        }),
      ),
    })
    .optional(),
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
