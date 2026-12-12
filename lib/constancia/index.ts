/**
 * Constancia de aporte trazable: lo público de la lectura del kernel, el
 * nivel calculado y el código de verificación. Nada aquí escribe.
 *
 * Solo se publica la constancia de personas jurídicas, y sin datos
 * personales: ni NIT, ni usuarios, ni receptores, ni payloads de la espina.
 */
import { createHash } from "node:crypto";
import {
  type ConstanciaAsignacion,
  type ConstanciaEvento,
  type LecturaConstancia,
  leerConstancia,
  listarActores,
  listarCompromisos,
} from "@control-vivo/kernel";
import {
  buscarAccion,
  type Decision,
  type TipoActor,
} from "@control-vivo/ontology";

/**
 * Persona jurídica en Colombia: NIT de nueve dígitos que empieza por 8 o 9,
 * con dígito de verificación. Una persona natural usa su cédula como NIT; su
 * constancia no se publica.
 */
export function esPersonaJuridica(nit: string): boolean {
  return /^[89]\d{8}-\d$/.test(nit.trim());
}

export type Nivel = "comprometido" | "en_ejecucion" | "entregado_y_verificado";

export const NIVELES: { nivel: Nivel; titulo: string; regla: string }[] = [
  {
    nivel: "comprometido",
    titulo: "Comprometido",
    regla: "Hay aporte vigente y todavía ninguna asignación a su nombre.",
  },
  {
    nivel: "en_ejecucion",
    titulo: "En ejecución",
    regla:
      "Hay asignaciones a su nombre y al menos un peso asignado aún sin factura o sin recibido verificado.",
  },
  {
    nivel: "entregado_y_verificado",
    titulo: "Entregado y verificado",
    regla:
      "Cada peso asignado a su nombre tiene factura y recibido verificado por el receptor.",
  },
];

type Montos = Pick<
  ConstanciaAsignacion,
  "asignadoCop" | "facturadoCop" | "recibidoCop" | "pagadoCop"
>;

/** El nivel se calcula; nunca se escribe a mano. */
export function nivelDe(asignaciones: Montos[]): Nivel {
  if (asignaciones.length === 0) {
    return "comprometido";
  }
  const completo = asignaciones.every(
    (a) =>
      BigInt(a.facturadoCop) >= BigInt(a.asignadoCop) &&
      BigInt(a.recibidoCop) >= BigInt(a.asignadoCop),
  );
  return completo ? "entregado_y_verificado" : "en_ejecucion";
}

export type EstadoFraccion =
  | "asignado"
  | "facturado"
  | "recibido_y_verificado"
  | "pagado";

export const ESTADOS_FRACCION: Record<EstadoFraccion, string> = {
  asignado: "Asignado",
  facturado: "Facturado",
  recibido_y_verificado: "Recibido y verificado",
  pagado: "Pagado",
};

/** La etapa que la fracción completa entera, peso por peso. */
export function estadoDe(montos: Montos): EstadoFraccion {
  const asignado = BigInt(montos.asignadoCop);
  if (BigInt(montos.pagadoCop) >= asignado) return "pagado";
  if (
    BigInt(montos.facturadoCop) >= asignado &&
    BigInt(montos.recibidoCop) >= asignado
  )
    return "recibido_y_verificado";
  if (BigInt(montos.facturadoCop) >= asignado) return "facturado";
  return "asignado";
}

/** Código corto derivado del hash del último evento incluido. */
export function codigoVerificacion(actorId: string, hash: string): string {
  const hex = createHash("sha256")
    .update(`constancia:${actorId.toLowerCase()}:${hash}`)
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();
  return `CV-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

function normalizarCodigo(codigo: string): string {
  return codigo.trim().toUpperCase();
}

export interface EventoPublico {
  seq: string;
  accion: string;
  actionId: string;
  decision: Decision;
  creadoEn: string;
  hash: string;
}

export interface Fraccion {
  clave: string;
  rubroCodigo: string;
  rubroNombre: string;
  municipio: string;
  conceptos: string[];
  asignadoCop: string;
  facturadoCop: string;
  recibidoCop: string;
  pagadoCop: string;
  estado: EstadoFraccion;
  eventos: EventoPublico[];
}

export interface ConstanciaPublica {
  /** Consecutivo: la secuencia de la espina del último evento incluido. */
  numero: string;
  codigo: string | null;
  emitidaEn: string;
  /** Hora del último evento incluido. */
  estadoAl: string | null;
  emergencia: string;
  actor: { actorId: string; nombre: string; tipo: TipoActor };
  nivel: Nivel;
  totales: LecturaConstancia["totales"];
  compromisos: {
    montoCop: string;
    soporte: string;
    estado: "vigente" | "retirado";
    creadoEn: string;
    retiradoEn: string | null;
    eventos: EventoPublico[];
  }[];
  fracciones: Fraccion[];
  /** Registro del actor e intentos a su nombre que no crearon nada. */
  otrosEventos: EventoPublico[];
}

function publico(evento: ConstanciaEvento): EventoPublico {
  return {
    seq: evento.seq,
    accion: buscarAccion(evento.actionId)?.titulo ?? evento.actionId,
    actionId: evento.actionId,
    decision: evento.decision,
    creadoEn: evento.creadoEn,
    hash: evento.hash,
  };
}

function suma(valores: string[]): string {
  return valores.reduce((t, v) => t + BigInt(v), 0n).toString();
}

/** Arma lo público. Sin NIT, usuarios, receptores ni payloads. */
export function construirConstancia(
  lectura: LecturaConstancia,
  ahora: Date,
): ConstanciaPublica {
  const { actor, eventos } = lectura;
  const ultimo = eventos.at(-1);
  const grupos = new Map<string, ConstanciaAsignacion[]>();
  for (const a of lectura.asignaciones) {
    const clave = `${a.rubroCodigo}|${a.municipio}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), a]);
  }
  const fracciones: Fraccion[] = [...grupos].map(([clave, filas]) => {
    const ids = new Set(filas.map((f) => f.asignacionId));
    const montos = {
      asignadoCop: suma(filas.map((f) => f.asignadoCop)),
      facturadoCop: suma(filas.map((f) => f.facturadoCop)),
      recibidoCop: suma(filas.map((f) => f.recibidoCop)),
      pagadoCop: suma(filas.map((f) => f.pagadoCop)),
    };
    return {
      clave,
      rubroCodigo: filas[0].rubroCodigo,
      rubroNombre: filas[0].rubroNombre,
      municipio: filas[0].municipio,
      conceptos: filas.map((f) => f.concepto),
      ...montos,
      // Una fracción completa una etapa solo si cada asignación suya la completa.
      estado: filas
        .map(estadoDe)
        .reduce((menor, e) => (orden(e) < orden(menor) ? e : menor)),
      eventos: eventos
        .filter((e) => e.asignacionId && ids.has(e.asignacionId))
        .map(publico),
    };
  });
  return {
    numero: `CA-${(ultimo?.seq ?? "0").padStart(6, "0")}`,
    codigo: ultimo ? codigoVerificacion(actor.actorId, ultimo.hash) : null,
    emitidaEn: ahora.toISOString(),
    estadoAl: ultimo?.creadoEn ?? null,
    emergencia: lectura.workspace.nombre,
    actor: { actorId: actor.actorId, nombre: actor.nombre, tipo: actor.tipo },
    nivel: nivelDe(lectura.asignaciones),
    totales: lectura.totales,
    compromisos: lectura.compromisos.map((c) => ({
      montoCop: c.montoCop,
      soporte: c.soporte,
      estado: c.estado,
      creadoEn: c.creadoEn,
      retiradoEn: c.retiradoEn,
      eventos: eventos
        .filter((e) => e.compromisoId === c.compromisoId)
        .map(publico),
    })),
    fracciones,
    otrosEventos: eventos
      .filter((e) => !e.asignacionId && !e.compromisoId)
      .map(publico),
  };
}

const ORDEN: EstadoFraccion[] = [
  "asignado",
  "facturado",
  "recibido_y_verificado",
  "pagado",
];
function orden(estado: EstadoFraccion): number {
  return ORDEN.indexOf(estado);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function leerPublicable(workspaceId: string, actorId: string) {
  if (!UUID.test(actorId)) {
    return undefined;
  }
  const lectura = await leerConstancia(workspaceId, actorId.toLowerCase());
  if (!lectura || !esPersonaJuridica(lectura.actor.nit)) {
    return undefined;
  }
  return lectura;
}

/** La constancia pública, o null si no existe o no se publica (404). */
export async function leerConstanciaPublica(
  workspaceId: string,
  actorId: string,
  ahora = new Date(),
): Promise<ConstanciaPublica | null> {
  const lectura = await leerPublicable(workspaceId, actorId);
  return lectura ? construirConstancia(lectura, ahora) : null;
}

export type ResultadoVerificacion =
  | "vigente"
  | "desactualizada"
  | "desconocida";

export interface Verificacion {
  resultado: ResultadoVerificacion;
  /** La constancia vigente, para comparar. */
  numeroVigente: string;
  codigoVigente: string | null;
  actor: string;
}

/**
 * Recalcula la constancia y compara el código. Vigente: coincide con la de
 * hoy. Desactualizada: es de una versión anterior (hay eventos más nuevos).
 * Desconocida: ningún evento de este actor produce ese código.
 */
export async function verificarConstancia(
  workspaceId: string,
  actorId: string,
  codigo: string,
): Promise<Verificacion | null> {
  const lectura = await leerPublicable(workspaceId, actorId);
  if (!lectura) {
    return null;
  }
  const actual = construirConstancia(lectura, new Date());
  const buscado = normalizarCodigo(codigo);
  const anteriores = lectura.eventos
    .slice(0, -1)
    .map((e) => codigoVerificacion(lectura.actor.actorId, e.hash));
  return {
    resultado:
      actual.codigo && buscado === actual.codigo
        ? "vigente"
        : anteriores.includes(buscado)
          ? "desactualizada"
          : "desconocida",
    numeroVigente: actual.numero,
    codigoVigente: actual.codigo,
    actor: lectura.actor.nombre,
  };
}

export interface Aportante {
  actorId: string;
  nombre: string;
  tipo: TipoActor;
  comprometidoCop: string;
}

/** Actores con constancia publicable, para la Vista Ciudadana. Sin NIT. */
export async function leerAportantes(
  workspaceId: string,
): Promise<Aportante[]> {
  const [actores, compromisos] = await Promise.all([
    listarActores(workspaceId),
    listarCompromisos(workspaceId),
  ]);
  return actores
    .filter((a) => esPersonaJuridica(a.nit))
    .map((a) => ({
      actorId: a.actorId,
      nombre: a.nombre,
      tipo: a.tipo,
      comprometidoCop: suma(
        compromisos
          .filter((c) => c.actorId === a.actorId && c.estado === "vigente")
          .map((c) => String(c.montoCop)),
      ),
    }));
}
