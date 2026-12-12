/**
 * Constancia de aporte trazable: lo público de la lectura del kernel, el
 * nivel calculado y el código de verificación. Nada aquí escribe.
 *
 * Reglas de lo público:
 *
 *   - Solo personas jurídicas (NIT de nueve dígitos que empieza por 8 o 9,
 *     con dígito de verificación). Sin NIT, usuarios, receptores ni payloads.
 *   - Ningún texto libre escrito en una acción llega a la página. El único
 *     texto libre publicado es el nombre de la persona jurídica de la que trata
 *     la constancia. El resto sale de un vocabulario fijo o de una referencia:
 *     rubro → nombre del rubro estatutario de la semilla, o "Rubro definido
 *     por la coordinación"; municipio → nombre oficial DIVIPOLA, o "Municipio
 *     no catalogado"; proveedor → "Proveedor 1, 2..."; soporte → referencia
 *     SOP-… (hash), nunca el texto. Los conceptos no se publican.
 *   - Validez: la constancia y su código son función de su contenido. El
 *     código es la huella de exactamente lo que la página afirma, más la
 *     secuencia del último evento: cualquier cambio en un saldo o un evento
 *     nuevo cambia el código, y el viejo responde "desactualizada".
 *   - Sin compromiso vigente no hay constancia vigente: la página es un
 *     historial rotulado, sin número, sin código y sin verificación de validez.
 */
import { createHash } from "node:crypto";
import {
  type ConstanciaAsignacion,
  type ConstanciaEvento,
  type ConstanciaVerificacion,
  type LecturaConstancia,
  leerConstancia,
  listarActores,
  listarAsignaciones,
  listarCompromisos,
} from "@control-vivo/kernel";
import {
  buscarAccion,
  type Decision,
  DIVIPOLA,
  type TipoActor,
} from "@control-vivo/ontology";
import { RUBROS } from "../../packages/kernel/scripts/seed";

/**
 * Persona jurídica en Colombia: NIT de nueve dígitos que empieza por 8 o 9,
 * con dígito de verificación. Una persona natural usa su cédula como NIT; su
 * constancia no se publica.
 */
export function esPersonaJuridica(nit: string): boolean {
  return /^[89]\d{8}-\d$/.test(nit.trim());
}

type NivelDeLaEscala =
  | "comprometido"
  | "en_ejecucion"
  | "entregado_y_verificado";

/** `sin_aporte_vigente` no está en la escala: no afirma nada. */
export type Nivel = NivelDeLaEscala | "sin_aporte_vigente";

export const NIVELES: {
  nivel: NivelDeLaEscala;
  titulo: string;
  regla: string;
}[] = [
  {
    nivel: "comprometido",
    titulo: "Comprometido",
    regla:
      "Hay aporte vigente y todavía ninguna asignación aprobada a su nombre.",
  },
  {
    nivel: "en_ejecucion",
    titulo: "En ejecución",
    regla:
      "Hay asignaciones aprobadas a su nombre y al menos un peso asignado aún sin factura liberada o sin recibido verificado.",
  },
  {
    nivel: "entregado_y_verificado",
    titulo: "Entregado y verificado",
    regla:
      "Cada peso asignado a su nombre tiene factura liberada y recibido verificado por el receptor.",
  },
];

export const SIN_APORTE_VIGENTE = {
  titulo: "Sin aporte vigente",
  regla:
    "No tiene compromiso vigente. Esta página es un historial: no es una constancia, no acredita ningún aporte y no tiene código de verificación.",
};

type Montos = Pick<
  ConstanciaAsignacion,
  "asignadoCop" | "facturadoCop" | "recibidoCop" | "pagadoCop"
>;

/**
 * El nivel se calcula; nunca se escribe a mano. Sin compromiso vigente no hay
 * nivel que afirmar, aunque haya entregas. Solo cuentan las asignaciones
 * aprobadas y, en ellas, las facturas liberadas.
 */
export function nivelDe(
  asignaciones: (Montos & Pick<ConstanciaAsignacion, "estado">)[],
  comprometidoCop: string,
): Nivel {
  if (BigInt(comprometidoCop) <= 0n) {
    return "sin_aporte_vigente";
  }
  const aprobadas = asignaciones.filter((a) => a.estado !== "apartada");
  if (aprobadas.length === 0) {
    return "comprometido";
  }
  const completo = aprobadas.every(
    (a) =>
      BigInt(a.facturadoCop) >= BigInt(a.asignadoCop) &&
      BigInt(a.recibidoCop) >= BigInt(a.asignadoCop),
  );
  return completo ? "entregado_y_verificado" : "en_ejecucion";
}

export type EstadoFraccion =
  | "pendiente_aprobacion"
  | "asignado"
  | "facturado"
  | "recibido_y_verificado"
  | "pagado";

export const ESTADOS_FRACCION: Record<EstadoFraccion, string> = {
  pendiente_aprobacion: "Pendiente de aprobación",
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

// --- Vocabularios fijos ----------------------------------------------------

const RUBRO_SIN_CATALOGO = "Rubro definido por la coordinación";
const MUNICIPIO_SIN_CATALOGO = "Municipio no catalogado";
const NOMBRES_RUBRO = new Map(RUBROS.map((r) => [r.codigo, r.nombre]));

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const MUNICIPIOS_POR_NOMBRE = new Map<string, typeof DIVIPOLA>();
for (const m of DIVIPOLA) {
  const clave = normalizar(m.municipio);
  MUNICIPIOS_POR_NOMBRE.set(clave, [
    ...(MUNICIPIOS_POR_NOMBRE.get(clave) ?? []),
    m,
  ]);
}

/**
 * Nombre oficial DIVIPOLA del municipio escrito, o "Municipio no catalogado".
 * Acepta "Nombre" o "Nombre, Departamento" / "Nombre (Departamento)".
 */
export function municipioPublico(texto: string): string {
  const [nombre, departamento] = texto.split(/[,(]/, 2).map(normalizar);
  const candidatos = MUNICIPIOS_POR_NOMBRE.get(nombre ?? "") ?? [];
  const elegidos = departamento
    ? candidatos.filter((m) => normalizar(m.departamento) === departamento)
    : candidatos;
  if (elegidos.length === 1) {
    return `${elegidos[0].municipio}, ${elegidos[0].departamento}`;
  }
  if (elegidos.length > 1) {
    return elegidos[0].municipio;
  }
  return MUNICIPIO_SIN_CATALOGO;
}

/** Referencia del soporte: un hash, nunca el texto. */
export function referenciaSoporte(compromisoId: string, soporte: string) {
  const hex = createHash("sha256")
    .update(`soporte:${compromisoId.toLowerCase()}:${soporte}`)
    .digest("hex")
    .slice(0, 10)
    .toUpperCase();
  return `SOP-${hex}`;
}

const FUENTES: Record<string, string> = {
  rues: "RUES",
  dian: "DIAN",
  procuraduria: "Procuraduría",
  contraloria: "Contraloría",
  secop_sanciones: "SECOP sanciones",
};

/**
 * Rótulos de las verificaciones externas según el origen registrado de cada
 * una: "simulada" solo si el registro dice simulado, "en línea" si dice croma.
 */
export function etiquetasDeVerificacion(
  verificaciones: ConstanciaVerificacion[],
): string[] {
  if (verificaciones.length === 0) {
    return ["Sin verificaciones externas registradas"];
  }
  const porOrigen = (origen: ConstanciaVerificacion["origen"]) =>
    [
      ...new Set(
        verificaciones
          .filter((v) => v.origen === origen)
          .map((v) => FUENTES[v.fuente] ?? "Otra fuente"),
      ),
    ].join(" y ");
  const rotulos: string[] = [];
  const simuladas = porOrigen("simulado");
  const enLinea = porOrigen("croma");
  if (simuladas) rotulos.push(`${simuladas}: verificación simulada`);
  if (enLinea) rotulos.push(`${enLinea}: verificación en línea`);
  return rotulos;
}

// --- Agrupación por clave estructurada --------------------------------------

/**
 * Agrupa por una tupla de claves con mapas anidados: nunca concatena
 * cadenas, así dos tuplas distintas jamás caen en el mismo grupo.
 */
export function agrupar<T>(
  filas: T[],
  clave: (fila: T) => readonly unknown[],
): T[][] {
  const raiz = new Map<unknown, unknown>();
  const grupos: T[][] = [];
  for (const fila of filas) {
    const partes = clave(fila);
    let nodo = raiz;
    for (const parte of partes.slice(0, -1)) {
      let siguiente = nodo.get(parte) as Map<unknown, unknown> | undefined;
      if (!siguiente) {
        siguiente = new Map();
        nodo.set(parte, siguiente);
      }
      nodo = siguiente;
    }
    const ultima = partes.at(-1);
    let grupo = nodo.get(ultima) as T[] | undefined;
    if (!grupo) {
      grupo = [];
      nodo.set(ultima, grupo);
      grupos.push(grupo);
    }
    grupo.push(fila);
  }
  return grupos;
}

// --- Constancia pública -------------------------------------------------------

export interface EventoPublico {
  seq: string;
  accion: string;
  actionId: string;
  decision: Decision;
  creadoEn: string;
  hash: string;
}

export interface Fraccion {
  /** Solo para la interfaz (llave de React). */
  clave: string;
  rubro: string;
  municipio: string;
  proveedor: string;
  /** Asignaciones apartadas: van en su propia fracción, nunca mezcladas. */
  pendiente: boolean;
  asignadoCop: string;
  facturadoCop: string;
  enRevisionCop: string;
  recibidoCop: string;
  pagadoCop: string;
  estado: EstadoFraccion;
  eventos: EventoPublico[];
}

export interface ConstanciaPublica {
  /** Hay constancia vigente: compromiso vigente mayor que cero. */
  vigente: boolean;
  /** Consecutivo (solo si es vigente): secuencia del último evento incluido. */
  numero: string | null;
  /** Huella de lo que afirma la página (solo si es vigente). */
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
    soporteRef: string;
    estado: "vigente" | "retirado";
    creadoEn: string;
    retiradoEn: string | null;
    eventos: EventoPublico[];
  }[];
  fracciones: Fraccion[];
  /**
   * Registro del actor, eventos de asignaciones anuladas e intentos a su
   * nombre que no crearon nada: todo evento que puede dar el número se ve.
   */
  otrosEventos: EventoPublico[];
  /** Origen registrado de las verificaciones de sus proveedores. */
  verificaciones: ConstanciaVerificacion[];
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

const ORDEN: EstadoFraccion[] = [
  "pendiente_aprobacion",
  "asignado",
  "facturado",
  "recibido_y_verificado",
  "pagado",
];
function orden(estado: EstadoFraccion): number {
  return ORDEN.indexOf(estado);
}

/** JSON con las llaves ordenadas: la misma afirmación da la misma huella. */
function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(",")}]`;
  if (valor && typeof valor === "object") {
    return `{${Object.keys(valor)
      .sort()
      .map(
        (k) =>
          `${JSON.stringify(k)}:${canonico((valor as Record<string, unknown>)[k])}`,
      )
      .join(",")}}`;
  }
  return JSON.stringify(valor);
}

const FORMATO_CODIGO =
  /^CV-(\d{6,})-([0-9A-F]{4})-([0-9A-F]{4})-([0-9A-F]{4})$/;

/** Código: secuencia del último evento y huella de lo que se afirma. */
export function codigoVerificacion(seq: string, afirmacion: unknown): string {
  const hex = createHash("sha256")
    .update(`constancia:${canonico(afirmacion)}`)
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();
  return `CV-${seq.padStart(6, "0")}-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

/** Arma lo público y su código. Sin NIT, usuarios, receptores, payloads ni textos libres. */
export function construirConstancia(
  lectura: LecturaConstancia,
  ahora: Date,
): ConstanciaPublica {
  const { actor, eventos } = lectura;
  const ultimo = eventos.at(-1);

  const ordinal = (prefijo: string) => {
    const vistos = new Map<string, string>();
    return (id: string) => {
      let nombre = vistos.get(id);
      if (!nombre) {
        nombre = `${prefijo} ${vistos.size + 1}`;
        vistos.set(id, nombre);
      }
      return nombre;
    };
  };
  const proveedor = ordinal("Proveedor");
  const rubroSinCatalogo = ordinal(RUBRO_SIN_CATALOGO);
  const rubro = (a: ConstanciaAsignacion) =>
    NOMBRES_RUBRO.get(a.rubroCodigo) ?? rubroSinCatalogo(a.rubroId);

  const mostradas = new Set(lectura.asignaciones.map((a) => a.asignacionId));
  const grupos = agrupar(lectura.asignaciones, (a) => [
    a.rubroId,
    a.municipio,
    a.proveedorId,
    a.estado === "apartada",
  ]);
  const fracciones: Fraccion[] = grupos.map((filas, i) => {
    const ids = new Set(filas.map((f) => f.asignacionId));
    const pendiente = filas[0].estado === "apartada";
    return {
      clave: `fraccion-${i + 1}`,
      rubro: rubro(filas[0]),
      municipio: municipioPublico(filas[0].municipio),
      proveedor: proveedor(filas[0].proveedorId),
      pendiente,
      asignadoCop: suma(filas.map((f) => f.asignadoCop)),
      facturadoCop: suma(filas.map((f) => f.facturadoCop)),
      enRevisionCop: suma(filas.map((f) => f.enRevisionCop)),
      recibidoCop: suma(filas.map((f) => f.recibidoCop)),
      pagadoCop: suma(filas.map((f) => f.pagadoCop)),
      // Una fracción completa una etapa solo si cada asignación suya la completa.
      estado: pendiente
        ? "pendiente_aprobacion"
        : filas
            .map(estadoDe)
            .reduce((menor, e) => (orden(e) < orden(menor) ? e : menor)),
      eventos: eventos
        .filter((e) => e.asignacionId && ids.has(e.asignacionId))
        .map(publico),
    };
  });

  const vigente = BigInt(lectura.totales.comprometidoCop) > 0n;
  const contenido = {
    estadoAl: ultimo?.creadoEn ?? null,
    emergencia: lectura.workspace.nombre,
    actor: { actorId: actor.actorId, nombre: actor.nombre, tipo: actor.tipo },
    nivel: nivelDe(lectura.asignaciones, lectura.totales.comprometidoCop),
    totales: lectura.totales,
    compromisos: lectura.compromisos.map((c) => ({
      montoCop: c.montoCop,
      soporteRef: referenciaSoporte(c.compromisoId, c.soporte),
      estado: c.estado,
      creadoEn: c.creadoEn,
      retiradoEn: c.retiradoEn,
      eventos: eventos
        .filter((e) => e.compromisoId === c.compromisoId)
        .map(publico),
    })),
    fracciones,
    otrosEventos: eventos
      .filter(
        (e) =>
          !e.compromisoId && !(e.asignacionId && mostradas.has(e.asignacionId)),
      )
      .map(publico),
    verificaciones: lectura.verificaciones,
  };
  const seq = ultimo?.seq ?? "0";
  return {
    vigente,
    numero: vigente ? `CA-${seq.padStart(6, "0")}` : null,
    codigo: vigente
      ? codigoVerificacion(seq, {
          workspaceId: lectura.workspace.id,
          ...contenido,
        })
      : null,
    emitidaEn: ahora.toISOString(),
    ...contenido,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function leerPublicable(workspaceId: string, actorId: string) {
  if (!UUID.test(actorId)) {
    return undefined;
  }
  const lectura = await leerConstancia(workspaceId, actorId);
  if (
    !lectura ||
    !esPersonaJuridica(lectura.actor.nit) ||
    !tieneAporte(lectura.compromisos.length, lectura.asignaciones.length)
  ) {
    return undefined;
  }
  return lectura;
}

/**
 * Sin ningún compromiso (ni siquiera uno retirado) y sin asignaciones vigentes
 * a su nombre no hay nada que mostrar: ni página ni listado.
 */
function tieneAporte(compromisos: number, asignaciones: number): boolean {
  return compromisos > 0 || asignaciones > 0;
}

/** La constancia pública (o el historial), o null si no se publica (404). */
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
  /** Si hoy hay constancia vigente; sin ella nada responde "vigente". */
  hayVigente: boolean;
  numeroVigente: string | null;
  codigoVigente: string | null;
  actor: string;
}

/**
 * Recalcula la constancia y compara el código. Vigente: coincide con la de
 * hoy (y hoy hay constancia vigente). Desactualizada: tiene la forma de un
 * código y su secuencia es un evento de este aportante, pero no coincide con
 * lo que hoy se afirma. Desconocida: cualquier otra cosa.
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
  const buscado = codigo.trim().toUpperCase();
  const forma = FORMATO_CODIGO.exec(buscado);
  const secuencias = new Set(lectura.eventos.map((e) => e.seq));
  return {
    resultado:
      actual.codigo && buscado === actual.codigo
        ? "vigente"
        : forma && secuencias.has(String(Number(forma[1])))
          ? "desactualizada"
          : "desconocida",
    hayVigente: actual.vigente,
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

/** Actores con página publicable, para la Vista Ciudadana. Sin NIT. */
export async function leerAportantes(
  workspaceId: string,
): Promise<Aportante[]> {
  const [actores, compromisos, asignaciones] = await Promise.all([
    listarActores(workspaceId),
    listarCompromisos(workspaceId),
    listarAsignaciones(workspaceId),
  ]);
  return actores
    .filter(
      (a) =>
        esPersonaJuridica(a.nit) &&
        tieneAporte(
          compromisos.filter((c) => c.actorId === a.actorId).length,
          asignaciones.filter(
            (s) => s.actorId === a.actorId && s.estado !== "anulada",
          ).length,
        ),
    )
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
