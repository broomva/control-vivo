import type { NivelAlerta } from "@control-vivo/ontology";
import { conInstantanea, type Tx } from "./db";

/**
 * Prior Beta(1, 1) (suavizado de Laplace) para la precisión aprendida:
 * precision = (confirmadas + a) / (resueltas + a + b).
 * Sin historial (0 de 0), precision = 0.5 y peso normalizado = 1.0,
 * de modo que cualquier regla sin decisiones previas conserva su severidad base.
 */
export const PRIOR_RIESGO = {
  a: 1,
  b: 1,
} as const;

export interface PriorRiesgo {
  a: number;
  b: number;
}

/** Severidad base por nivel de alerta definida por la ontología. */
export const SEVERIDAD_BASE_ALERTA: Readonly<Record<NivelAlerta, number>> = {
  bloqueo: 100,
  revision: 60,
  aviso: 25,
};

/**
 * Trazas internas del agente que no representan alertas operativas de riesgo.
 * Coincide con la exclusión usada en la conversación del agente.
 */
export const CODIGOS_EXCLUIDOS_RIESGO = [
  "AGENTE_NOTA",
  "AGENTE_MENSAJE",
] as const;

const ESCALA_MONTO_COP = 1_000_000;
const PENDIENTE_LOG_MONTO = 0.15;
const LIMITE_DEFECTO = 50;
const LIMITE_MAXIMO = 200;
const ENTERO_NO_NEGATIVO = /^\d+$/;

export type ResolucionAlerta = "confirmada" | "descartada";

export interface DesenlaceMesa {
  codigo: string;
  proveedorId: string | null;
  resolucion: ResolucionAlerta;
}

export interface ConteoHistorial {
  confirmadas: number;
  descartadas: number;
  resueltas: number;
  precisionSuavizada: number;
  precisionPorcentaje: number;
  peso: number;
}

export interface AlertaParaPriorizar {
  id: string;
  eventoId: string | null;
  actionId: string | null;
  nivel: NivelAlerta;
  codigo: string;
  mensaje: string;
  datos: Record<string, unknown>;
  estado: "abierta" | "resuelta";
  creadoEn: string;
  proveedorId: string | null;
  proveedorNombre: string | null;
  montoCop: string | null;
}

export interface PartesPrioridad {
  severidadBase: number;
  pesoAprendido: number;
  factorMonto: number;
  montoCop: string | null;
  prior: PriorRiesgo;
  porRegla: ConteoHistorial;
  porProveedor: ConteoHistorial | null;
}

export interface AlertaPriorizada extends AlertaParaPriorizar {
  puntaje: number;
  partes: PartesPrioridad;
  explicacion: string;
}

export interface ResultadoAlertasPriorizadas {
  alertas: AlertaPriorizada[];
  total: number;
  devueltas: number;
  limite: number;
  truncado: boolean;
  totalDesenlaces: number;
  prior: PriorRiesgo;
}

export interface OpcionesLecturaPrioridad {
  nivel?: NivelAlerta;
  limite?: number;
  excluirCodigos?: readonly string[];
  prior?: PriorRiesgo;
}

function redondear(valor: number, decimales: number): number {
  const factor = 10 ** decimales;
  return Math.round(valor * factor) / factor;
}

function montoBigInt(montoCop: string | null): bigint {
  if (!montoCop || !ENTERO_NO_NEGATIVO.test(montoCop)) return 0n;
  return BigInt(montoCop);
}

function normalizarMonto(crudo: string | null | undefined): string | null {
  if (!crudo) return null;
  const limpio = crudo.trim();
  return ENTERO_NO_NEGATIVO.test(limpio) ? limpio : null;
}

/**
 * Calcula la precisión suavizada (confirmadas + a) / (resueltas + a + b)
 * y el peso relativo respecto al prior p0 = a / (a + b).
 */
export function calcularPrecisionSuavizada(
  confirmadas: number,
  resueltas: number,
  prior: PriorRiesgo = PRIOR_RIESGO,
): ConteoHistorial {
  const c = Math.max(0, Math.trunc(confirmadas));
  const r = Math.max(c, Math.trunc(resueltas));
  const d = r - c;
  const p0 = prior.a / (prior.a + prior.b);
  const precisionCruda = (c + prior.a) / (r + prior.a + prior.b);
  const pesoCrudo = r === 0 ? 1 : precisionCruda / p0;
  return {
    confirmadas: c,
    descartadas: d,
    resueltas: r,
    precisionSuavizada: redondear(precisionCruda, 4),
    precisionPorcentaje: redondear(precisionCruda * 100, 1),
    peso: redondear(pesoCrudo, 4),
  };
}

/**
 * Factor determinista y acotado por monto en juego (COP).
 * Devuelve 1 cuando la alerta no tiene monto positivo asociado y crece de forma
 * logarítmica para que los montos altos desempaten y pesen sin anular la precisión aprendida.
 */
export function calcularFactorMonto(montoCop: string | null): number {
  const monto = montoBigInt(montoCop);
  if (monto <= 0n) return 1;
  const enMillones = Number(monto) / ESCALA_MONTO_COP;
  return redondear(1 + PENDIENTE_LOG_MONTO * Math.log10(1 + enMillones), 4);
}

/**
 * Agrega desenlaces almacenados de la Mesa por código de regla y por proveedor.
 */
export function construirHistorialRiesgo(
  desenlaces: readonly DesenlaceMesa[],
  prior: PriorRiesgo = PRIOR_RIESGO,
): {
  porRegla: Map<string, ConteoHistorial>;
  porProveedor: Map<string, ConteoHistorial>;
} {
  const acumRegla = new Map<
    string,
    { confirmadas: number; resueltas: number }
  >();
  const acumProveedor = new Map<
    string,
    { confirmadas: number; resueltas: number }
  >();

  for (const item of desenlaces) {
    const esConfirmada = item.resolucion === "confirmada" ? 1 : 0;
    const reg = acumRegla.get(item.codigo) ?? { confirmadas: 0, resueltas: 0 };
    reg.confirmadas += esConfirmada;
    reg.resueltas += 1;
    acumRegla.set(item.codigo, reg);

    if (item.proveedorId) {
      const prov = acumProveedor.get(item.proveedorId) ?? {
        confirmadas: 0,
        resueltas: 0,
      };
      prov.confirmadas += esConfirmada;
      prov.resueltas += 1;
      acumProveedor.set(item.proveedorId, prov);
    }
  }

  const porRegla = new Map<string, ConteoHistorial>();
  for (const [codigo, conteo] of acumRegla) {
    porRegla.set(
      codigo,
      calcularPrecisionSuavizada(conteo.confirmadas, conteo.resueltas, prior),
    );
  }

  const porProveedor = new Map<string, ConteoHistorial>();
  for (const [proveedorId, conteo] of acumProveedor) {
    porProveedor.set(
      proveedorId,
      calcularPrecisionSuavizada(conteo.confirmadas, conteo.resueltas, prior),
    );
  }

  return { porRegla, porProveedor };
}

/**
 * Redacta una explicación breve en español llano a partir de los conteos reales.
 */
export function explicarPrioridadAlerta(
  porRegla: ConteoHistorial,
  porProveedor: ConteoHistorial | null,
): string {
  const tieneRegla = porRegla.resueltas > 0;
  const tieneProveedor = porProveedor !== null && porProveedor.resueltas > 0;
  if (tieneRegla && tieneProveedor) {
    return `Este tipo de alerta se confirmó ${porRegla.confirmadas} de ${porRegla.resueltas} veces en esta Mesa; para este proveedor, ${porProveedor.confirmadas} de ${porProveedor.resueltas}.`;
  }
  if (tieneRegla) {
    return `Este tipo de alerta se confirmó ${porRegla.confirmadas} de ${porRegla.resueltas} veces en esta Mesa.`;
  }
  if (tieneProveedor) {
    return `Sin historial resuelto para este tipo de alerta; para este proveedor se confirmaron ${porProveedor.confirmadas} de ${porProveedor.resueltas} alertas en esta Mesa.`;
  }
  return "Sin historial resuelto en esta Mesa; se ordena por severidad base y monto.";
}

/**
 * Función pura que clasifica alertas abiertas combinando severidad base,
 * peso aprendido de desenlaces reales en Mesa (por regla y por proveedor) y monto en juego.
 */
export function priorizarAlertas(
  alertas: readonly AlertaParaPriorizar[],
  desenlaces: readonly DesenlaceMesa[],
  opciones: { prior?: PriorRiesgo } = {},
): AlertaPriorizada[] {
  const prior = opciones.prior ?? PRIOR_RIESGO;
  const { porRegla, porProveedor } = construirHistorialRiesgo(
    desenlaces,
    prior,
  );
  const sinHistorial = calcularPrecisionSuavizada(0, 0, prior);

  const evaluadas: AlertaPriorizada[] = alertas.map((alerta) => {
    const severidadBase = SEVERIDAD_BASE_ALERTA[alerta.nivel];
    const historialRegla = porRegla.get(alerta.codigo) ?? sinHistorial;
    const historialProveedor = alerta.proveedorId
      ? (porProveedor.get(alerta.proveedorId) ?? null)
      : null;

    const pesoAprendidoCrudo =
      historialProveedor && historialProveedor.resueltas > 0
        ? Math.sqrt(historialRegla.peso * historialProveedor.peso)
        : historialRegla.peso;
    const pesoAprendido = redondear(pesoAprendidoCrudo, 4);
    const montoCop = normalizarMonto(alerta.montoCop);
    const factorMonto = calcularFactorMonto(montoCop);
    const puntaje = redondear(severidadBase * pesoAprendido * factorMonto, 2);

    return {
      ...alerta,
      montoCop,
      puntaje,
      partes: {
        severidadBase,
        pesoAprendido,
        factorMonto,
        montoCop,
        prior,
        porRegla: historialRegla,
        porProveedor: historialProveedor,
      },
      explicacion: explicarPrioridadAlerta(historialRegla, historialProveedor),
    };
  });

  return evaluadas.sort((a, b) => {
    if (b.puntaje !== a.puntaje) return b.puntaje - a.puntaje;
    if (b.partes.severidadBase !== a.partes.severidadBase) {
      return b.partes.severidadBase - a.partes.severidadBase;
    }
    const montoA = montoBigInt(a.montoCop);
    const montoB = montoBigInt(b.montoCop);
    if (montoB !== montoA) return montoB > montoA ? 1 : -1;
    if (b.creadoEn !== a.creadoEn) {
      return b.creadoEn.localeCompare(a.creadoEn);
    }
    return a.id.localeCompare(b.id);
  });
}

function fechaIso(valor: Date | string): string {
  return valor instanceof Date
    ? valor.toISOString()
    : new Date(valor).toISOString();
}

/**
 * Lee los desenlaces almacenados de la Mesa para un espacio de trabajo:
 * 1) Resoluciones explícitas en `alertas.resolucion` (`confirmada` | `descartada`).
 * 2) Decisiones reales de la Mesa en `spine_events` (`factura.resolver`,
 *    `asignacion.anular`, `asignacion.aprobar`, `proveedor.resolver`) asociadas a
 *    la entidad de la alerta y posteriores al evento origen.
 */
export async function leerDesenlacesMesaEn(
  tx: Tx,
  workspaceId: string,
  excluirCodigos: readonly string[] = CODIGOS_EXCLUIDOS_RIESGO,
): Promise<DesenlaceMesa[]> {
  const { rows } = await tx.query<{
    codigo: string;
    proveedor_id: string | null;
    resolucion: ResolucionAlerta;
  }>(
    `with alertas_base as (
       select a.id,
              a.codigo,
              a.estado,
              a.resolucion,
              a.creado_en,
              orig.seq as orig_seq,
              orig.action_id as orig_action,
              coalesce(nullif(a.datos->>'facturaId', ''), nullif(orig.payload->>'facturaId', '')) as factura_id,
              coalesce(
                nullif(a.datos->>'asignacionId', ''),
                nullif(orig.payload->>'asignacionId', ''),
                f.asignacion_id::text
              ) as asignacion_id,
              coalesce(
                nullif(a.datos->>'proveedorId', ''),
                nullif(orig.payload->>'proveedorId', ''),
                asig.proveedor_id::text
              ) as proveedor_id
         from alertas a
         left join spine_events orig
           on orig.workspace_id = a.workspace_id and orig.id = a.evento_id
         left join facturas f
           on f.workspace_id = a.workspace_id
          and f.id::text = coalesce(nullif(a.datos->>'facturaId', ''), nullif(orig.payload->>'facturaId', ''))
         left join asignaciones asig
           on asig.workspace_id = a.workspace_id
          and asig.id::text = coalesce(
                nullif(a.datos->>'asignacionId', ''),
                nullif(orig.payload->>'asignacionId', ''),
                f.asignacion_id::text
              )
        where a.workspace_id = $1
          and not (a.codigo = any($2::text[]))
     ),
     evaluadas as (
       select b.codigo,
              b.proveedor_id,
              coalesce(
                case
                  when b.estado = 'resuelta' and b.resolucion in ('confirmada', 'descartada')
                    then b.resolucion
                  else null
                end,
                case
                  when b.factura_id is not null then (
                    select case res.payload->>'decision'
                             when 'rechazar' then 'confirmada'
                             when 'liberar' then 'descartada'
                             else null
                           end
                      from spine_events res
                     where res.workspace_id = $1
                       and res.action_id = 'factura.resolver'
                       and res.decision <> 'bloqueado'
                       and res.payload->>'facturaId' = b.factura_id
                       and (b.orig_seq is null or res.seq > b.orig_seq)
                       and res.creado_en >= b.creado_en
                     order by res.seq desc
                     limit 1
                  )
                  else null
                end,
                case
                  when b.asignacion_id is not null then (
                    select case res.action_id
                             when 'asignacion.anular' then 'confirmada'
                             when 'asignacion.aprobar' then 'descartada'
                             else null
                           end
                      from spine_events res
                     where res.workspace_id = $1
                       and res.action_id in ('asignacion.anular', 'asignacion.aprobar')
                       and res.decision <> 'bloqueado'
                       and res.payload->>'asignacionId' = b.asignacion_id
                       and (b.orig_seq is null or res.seq > b.orig_seq)
                       and res.creado_en >= b.creado_en
                     order by res.seq desc
                     limit 1
                  )
                  else null
                end,
                case
                  when b.proveedor_id is not null
                   and (
                     b.orig_action in ('proveedor.inscribir', 'proveedor.verificar')
                     or (b.orig_action is null and b.factura_id is null and b.asignacion_id is null)
                   ) then (
                    select case res.payload->>'decision'
                             when 'rechazar' then 'confirmada'
                             when 'precalificar' then 'descartada'
                             else null
                           end
                      from spine_events res
                     where res.workspace_id = $1
                       and res.action_id = 'proveedor.resolver'
                       and res.decision <> 'bloqueado'
                       and res.payload->>'proveedorId' = b.proveedor_id
                       and (b.orig_seq is null or res.seq > b.orig_seq)
                       and res.creado_en >= b.creado_en
                     order by res.seq desc
                     limit 1
                  )
                  else null
                end
              ) as resolucion
         from alertas_base b
     )
     select codigo, proveedor_id, resolucion
       from evaluadas
      where resolucion is not null`,
    [workspaceId, [...excluirCodigos]],
  );

  return rows.map((r) => ({
    codigo: r.codigo,
    proveedorId: r.proveedor_id,
    resolucion: r.resolucion,
  }));
}

/**
 * Lee y prioriza las alertas abiertas de un espacio dentro de una transacción de lectura.
 */
export async function leerAlertasPriorizadasEn(
  tx: Tx,
  workspaceId: string,
  opciones: OpcionesLecturaPrioridad = {},
): Promise<ResultadoAlertasPriorizadas> {
  const excluirCodigos = opciones.excluirCodigos ?? CODIGOS_EXCLUIDOS_RIESGO;
  const prior = opciones.prior ?? PRIOR_RIESGO;
  const limiteSolicitado = opciones.limite ?? LIMITE_DEFECTO;
  const limite = Math.max(
    1,
    Math.min(LIMITE_MAXIMO, Math.trunc(limiteSolicitado)),
  );

  const condiciones = [
    "a.workspace_id = $1",
    "a.estado = 'abierta'",
    "not (a.codigo = any($2::text[]))",
  ];
  const params: unknown[] = [workspaceId, [...excluirCodigos]];
  if (opciones.nivel) {
    params.push(opciones.nivel);
    condiciones.push(`a.nivel = $${params.length}`);
  }

  const [{ rows: filasAbiertas }, desenlaces] = await Promise.all([
    tx.query<{
      id: string;
      evento_id: string | null;
      action_id: string | null;
      nivel: NivelAlerta;
      codigo: string;
      mensaje: string;
      datos: Record<string, unknown>;
      estado: "abierta" | "resuelta";
      creado_en: Date | string;
      proveedor_id: string | null;
      proveedor_nombre: string | null;
      monto_cop: string | null;
    }>(
      `select a.id,
              a.evento_id,
              orig.action_id,
              a.nivel,
              a.codigo,
              a.mensaje,
              a.datos,
              a.estado,
              a.creado_en,
              coalesce(
                nullif(a.datos->>'proveedorId', ''),
                nullif(orig.payload->>'proveedorId', ''),
                asig.proveedor_id::text
              ) as proveedor_id,
              p.razon_social as proveedor_nombre,
              coalesce(
                nullif(a.datos->>'montoCop', ''),
                nullif(a.datos->>'valorCop', ''),
                nullif(a.datos->>'valorContratoCop', ''),
                nullif(a.datos->>'diferenciaCop', ''),
                nullif(a.datos->>'sinRespaldoCop', ''),
                nullif(a.datos->>'facturadoCop', ''),
                nullif(a.datos->>'pagadoCop', ''),
                nullif(a.datos->>'asignadoCop', ''),
                f.monto_cop::text,
                asig.monto_cop::text,
                nullif(orig.payload->>'montoCop', ''),
                nullif(orig.payload->>'valorCop', '')
              ) as monto_cop
         from alertas a
         left join spine_events orig
           on orig.workspace_id = a.workspace_id and orig.id = a.evento_id
         left join facturas f
           on f.workspace_id = a.workspace_id
          and f.id::text = coalesce(nullif(a.datos->>'facturaId', ''), nullif(orig.payload->>'facturaId', ''))
         left join asignaciones asig
           on asig.workspace_id = a.workspace_id
          and asig.id::text = coalesce(
                nullif(a.datos->>'asignacionId', ''),
                nullif(orig.payload->>'asignacionId', ''),
                f.asignacion_id::text
              )
         left join proveedores p
           on p.workspace_id = a.workspace_id
          and p.id::text = coalesce(
                nullif(a.datos->>'proveedorId', ''),
                nullif(orig.payload->>'proveedorId', ''),
                asig.proveedor_id::text
              )
        where ${condiciones.join(" and ")}`,
      params,
    ),
    leerDesenlacesMesaEn(tx, workspaceId, excluirCodigos),
  ]);

  const abiertas: AlertaParaPriorizar[] = filasAbiertas.map((r) => ({
    id: r.id,
    eventoId: r.evento_id,
    actionId: r.action_id,
    nivel: r.nivel,
    codigo: r.codigo,
    mensaje: r.mensaje,
    datos: r.datos ?? {},
    estado: r.estado,
    creadoEn: fechaIso(r.creado_en),
    proveedorId: r.proveedor_id,
    proveedorNombre: r.proveedor_nombre,
    montoCop: normalizarMonto(r.monto_cop),
  }));

  const ordenadas = priorizarAlertas(abiertas, desenlaces, { prior });
  const devueltas = ordenadas.slice(0, limite);

  return {
    alertas: devueltas,
    total: ordenadas.length,
    devueltas: devueltas.length,
    limite,
    truncado: ordenadas.length > devueltas.length,
    totalDesenlaces: desenlaces.length,
    prior,
  };
}

/**
 * Lee y prioriza las alertas abiertas de un espacio en una instantánea consistente.
 */
export function leerAlertasPriorizadas(
  workspaceId: string,
  opciones: OpcionesLecturaPrioridad = {},
): Promise<ResultadoAlertasPriorizadas> {
  return conInstantanea((tx) =>
    leerAlertasPriorizadasEn(tx, workspaceId, opciones),
  );
}
