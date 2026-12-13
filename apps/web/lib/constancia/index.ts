/**
 * Lo público del aporte de un actor, en dos documentos separados. Cada uno
 * afirma solo lo que prueban filas con autoridad. Nada aquí escribe.
 *
 * A. Constancia de aporte: existe solo mientras el actor tiene compromiso
 *    vigente positivo. Muestra sus compromisos vigentes (monto, fecha y
 *    referencia del soporte), el total, el número y el código. El código es
 *    la huella de exactamente eso, más los ids de los compromisos: cambiar
 *    cualquier cifra mostrada cambia el código; un evento, una asignación o
 *    una verificación externa no lo tocan, porque no se muestran.
 * B. Seguimiento del aporte: informativo, con o sin compromiso vigente.
 *    Dónde están las asignaciones a su nombre, desde tablas: apartado,
 *    contratado, facturado con soporte validado, en revisión, recibido y
 *    pagado. No es una constancia y no lleva código.
 *
 * Reglas comunes:
 *   - Por defecto no se nombra a nadie: solo aportantes cuyo `tipo`
 *     registrado solo puede ser una persona jurídica (`publico`, `ong`,
 *     `cooperante`). `privado` y cualquier otro tipo: 404. Nada se infiere
 *     de la forma del documento. Sin NIT, usuarios ni receptores.
 *   - Ningún texto libre escrito en una acción llega a la página. El único
 *     texto libre publicado es el nombre de la persona jurídica de la que
 *     trata. Rubro, municipio, proveedor y soporte salen de un vocabulario
 *     fijo o de una referencia (SOP-…), nunca del texto escrito.
 *   - Nada se deriva de `spine_events`: ni eventos, ni hashes, ni rótulos de
 *     verificación.
 */
import { createHash } from "node:crypto";
import {
  type ConstanciaAsignacion,
  type LecturaConstancia,
  leerConstancia,
  listarActores,
  listarAsignaciones,
  listarCompromisos,
} from "@control-vivo/kernel";
import { DIVIPOLA, type TipoActor } from "@control-vivo/ontology";
import { RUBROS } from "../../../../packages/kernel/scripts/seed";

export const TITULO_CONSTANCIA = "Constancia de aporte";
export const TITULO_SEGUIMIENTO = "Seguimiento del aporte";

const TIPOS_NOMBRABLES: ReadonlySet<string> = new Set<TipoActor>([
  "publico",
  "ong",
  "cooperante",
]);

/**
 * Si un aportante puede nombrarse en una página pública: solo si su `tipo`
 * registrado solo puede ser una persona jurídica. `privado` puede ser una
 * persona natural, y lo desconocido tampoco se nombra.
 */
export function esAportanteNombrable(tipo: string): boolean {
  return TIPOS_NOMBRABLES.has(tipo);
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

function suma(valores: string[]): string {
  return valores.reduce((t, v) => t + BigInt(v), 0n).toString();
}

// --- A. Constancia de aporte ------------------------------------------------

export interface ConstanciaPublica {
  numero: string;
  codigo: string;
  /** Fecha de la consulta; no es parte de lo que se certifica. */
  consultadaEn: string;
  emergencia: string;
  actor: { actorId: string; nombre: string; tipo: TipoActor };
  compromisos: { montoCop: string; creadoEn: string; soporteRef: string }[];
  totalCop: string;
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

const FORMATO_CODIGO = /^CV-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;

/** Huella de lo que la constancia afirma. */
function huella(afirmacion: unknown): string {
  return createHash("sha256")
    .update(`constancia:${canonico(afirmacion)}`)
    .digest("hex")
    .slice(0, 16)
    .toUpperCase();
}

/**
 * La constancia, o null si el actor no tiene compromiso vigente positivo:
 * sin él no hay constancia, solo seguimiento.
 */
export function construirConstancia(
  lectura: LecturaConstancia,
  ahora: Date,
): ConstanciaPublica | null {
  const vigentes = lectura.compromisos.filter(
    (c) => c.estado === "vigente" && BigInt(c.montoCop) > 0n,
  );
  const totalCop = suma(vigentes.map((c) => c.montoCop));
  if (BigInt(totalCop) <= 0n) {
    return null;
  }
  const contenido = {
    emergencia: lectura.workspace.nombre,
    actor: {
      actorId: lectura.actor.actorId,
      nombre: lectura.actor.nombre,
      tipo: lectura.actor.tipo,
    },
    compromisos: vigentes.map((c) => ({
      montoCop: c.montoCop,
      creadoEn: c.creadoEn,
      soporteRef: referenciaSoporte(c.compromisoId, c.soporte),
    })),
    totalCop,
  };
  const hex = huella({
    workspaceId: lectura.workspace.id,
    compromisoIds: vigentes.map((c) => c.compromisoId),
    ...contenido,
  });
  return {
    numero: `CA-${hex.slice(0, 8)}`,
    codigo: `CV-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`,
    consultadaEn: ahora.toISOString(),
    ...contenido,
  };
}

// --- B. Seguimiento del aporte ----------------------------------------------

export type EstadoFraccion =
  | "pendiente_aprobacion"
  | "asignado"
  | "facturado"
  | "recibido"
  | "pagado";

export const ESTADOS_FRACCION: Record<EstadoFraccion, string> = {
  pendiente_aprobacion: "Apartado, pendiente de aprobación",
  asignado: "Contratado, sin facturar",
  facturado: "Facturado",
  recibido: "Facturado y recibido",
  pagado: "Pagado",
};

type Montos = Pick<
  ConstanciaAsignacion,
  "asignadoCop" | "facturadoCop" | "recibidoCop" | "pagadoCop"
>;

/** La etapa que la asignación completa entera, peso por peso. */
export function estadoDe(montos: Montos): EstadoFraccion {
  const asignado = BigInt(montos.asignadoCop);
  if (BigInt(montos.pagadoCop) >= asignado) return "pagado";
  if (
    BigInt(montos.facturadoCop) >= asignado &&
    BigInt(montos.recibidoCop) >= asignado
  )
    return "recibido";
  if (BigInt(montos.facturadoCop) >= asignado) return "facturado";
  return "asignado";
}

/**
 * Contratado, como en el tablero: lo aprobado que aún no se ha pagado. Así
 * apartado + contratado + pagado cuadra con el tablero.
 */
function contratadoDe(a: ConstanciaAsignacion): string {
  return (BigInt(a.asignadoCop) - BigInt(a.pagadoCop)).toString();
}

const ORDEN: EstadoFraccion[] = [
  "pendiente_aprobacion",
  "asignado",
  "facturado",
  "recibido",
  "pagado",
];

export interface Fraccion {
  /** Solo para la interfaz (llave de React). */
  clave: string;
  rubro: string;
  municipio: string;
  proveedor: string;
  /** Asignaciones apartadas: van en su propia fracción, nunca mezcladas. */
  pendiente: boolean;
  /** Apartado: monto de asignaciones aún sin aprobar. */
  apartadoCop: string;
  /** Contratado: lo aprobado que aún no se ha pagado (como el tablero). */
  contratadoCop: string;
  facturadoCop: string;
  enRevisionCop: string;
  recibidoCop: string;
  pagadoCop: string;
  estado: EstadoFraccion;
}

export interface SeguimientoPublico {
  consultadaEn: string;
  emergencia: string;
  actor: { actorId: string; nombre: string; tipo: TipoActor };
  /** Si hoy existe constancia de aporte (compromiso vigente positivo). */
  hayConstancia: boolean;
  totales: {
    comprometidoCop: string;
    retiradoCop: string;
    apartadoCop: string;
    contratadoCop: string;
    facturadoCop: string;
    enRevisionCop: string;
    recibidoCop: string;
    pagadoCop: string;
  };
  fracciones: Fraccion[];
}

export function construirSeguimiento(
  lectura: LecturaConstancia,
  ahora: Date,
): SeguimientoPublico {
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

  const asignaciones = lectura.asignaciones ?? [];
  const grupos = agrupar(asignaciones, (a) => [
    a.rubroId,
    a.municipio,
    a.proveedorId,
    a.estado === "apartada",
  ]);
  const fracciones: Fraccion[] = grupos.map((filas, i) => {
    const pendiente = filas[0].estado === "apartada";
    return {
      clave: `fraccion-${i + 1}`,
      rubro: rubro(filas[0]),
      municipio: municipioPublico(filas[0].municipio),
      proveedor: proveedor(filas[0].proveedorId),
      pendiente,
      apartadoCop: pendiente ? suma(filas.map((f) => f.asignadoCop)) : "0",
      contratadoCop: pendiente ? "0" : suma(filas.map(contratadoDe)),
      facturadoCop: suma(filas.map((f) => f.facturadoCop)),
      enRevisionCop: suma(filas.map((f) => f.enRevisionCop)),
      recibidoCop: suma(filas.map((f) => f.recibidoCop)),
      pagadoCop: suma(filas.map((f) => f.pagadoCop)),
      // Una fracción completa una etapa solo si cada asignación suya la completa.
      estado: pendiente
        ? "pendiente_aprobacion"
        : filas
            .map(estadoDe)
            .reduce((menor, e) =>
              ORDEN.indexOf(e) < ORDEN.indexOf(menor) ? e : menor,
            ),
    };
  });

  const { compromisos } = lectura;
  const aprobadas = asignaciones.filter((a) => a.estado !== "apartada");
  const comprometidoCop = suma(
    compromisos.filter((c) => c.estado === "vigente").map((c) => c.montoCop),
  );
  return {
    consultadaEn: ahora.toISOString(),
    emergencia: lectura.workspace.nombre,
    actor: {
      actorId: lectura.actor.actorId,
      nombre: lectura.actor.nombre,
      tipo: lectura.actor.tipo,
    },
    hayConstancia: BigInt(comprometidoCop) > 0n,
    totales: {
      comprometidoCop,
      retiradoCop: suma(
        compromisos
          .filter((c) => c.estado === "retirado")
          .map((c) => c.montoCop),
      ),
      apartadoCop: suma(
        asignaciones
          .filter((a) => a.estado === "apartada")
          .map((a) => a.asignadoCop),
      ),
      contratadoCop: suma(aprobadas.map(contratadoDe)),
      facturadoCop: suma(aprobadas.map((a) => a.facturadoCop)),
      enRevisionCop: suma(aprobadas.map((a) => a.enRevisionCop)),
      recibidoCop: suma(aprobadas.map((a) => a.recibidoCop)),
      pagadoCop: suma(aprobadas.map((a) => a.pagadoCop)),
    },
    fracciones,
  };
}

// --- Lectura pública ---------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Aportante nombrable con algún compromiso (aunque esté retirado) o alguna
 * asignación viva a su nombre; si no, nada se publica (404).
 */
async function leerPublicable(
  workspaceId: string,
  actorId: string,
  conAsignaciones = false,
) {
  if (!UUID.test(actorId)) {
    return undefined;
  }
  const lectura = await leerConstancia(workspaceId, actorId, {
    conAsignaciones,
  });
  if (
    !lectura ||
    !esAportanteNombrable(lectura.actor.tipo) ||
    (lectura.compromisos.length === 0 && lectura.asignacionesVivas === 0)
  ) {
    return undefined;
  }
  return lectura;
}

export type PaginaDelAporte =
  | { tipo: "constancia"; constancia: ConstanciaPublica }
  | { tipo: "seguimiento"; actorId: string }
  | null;

/**
 * Qué responde `/constancia/[actorId]`: la constancia si existe; si no, el
 * seguimiento (la ruta redirige); null es 404.
 */
export async function leerPaginaDelAporte(
  workspaceId: string,
  actorId: string,
  ahora = new Date(),
): Promise<PaginaDelAporte> {
  const lectura = await leerPublicable(workspaceId, actorId);
  if (!lectura) {
    return null;
  }
  const constancia = construirConstancia(lectura, ahora);
  return constancia
    ? { tipo: "constancia", constancia }
    : { tipo: "seguimiento", actorId: lectura.actor.actorId };
}

/** Título de la página según lo que de verdad existe. */
export function tituloDe(pagina: PaginaDelAporte): string {
  return `${pagina?.tipo === "constancia" ? TITULO_CONSTANCIA : TITULO_SEGUIMIENTO} · Control Vivo`;
}

export async function leerSeguimientoPublico(
  workspaceId: string,
  actorId: string,
  ahora = new Date(),
): Promise<SeguimientoPublico | null> {
  const lectura = await leerPublicable(workspaceId, actorId, true);
  return lectura ? construirSeguimiento(lectura, ahora) : null;
}

export type ResultadoVerificacion =
  | "vigente"
  | "desactualizada"
  | "desconocida";

export interface Verificacion {
  resultado: ResultadoVerificacion;
  /** El código de la constancia de hoy, o null si hoy no hay constancia. */
  codigoVigente: string | null;
  numeroVigente: string | null;
  actor: string;
}

/**
 * Vigente: coincide con el código de la constancia que existe hoy.
 * Desactualizada: tiene la forma de un código pero no coincide con lo de hoy
 * (no dice que la copia haya sido auténtica). Desconocida: no tiene la forma.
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
  return {
    resultado: !FORMATO_CODIGO.test(buscado)
      ? "desconocida"
      : actual && buscado === actual.codigo
        ? "vigente"
        : "desactualizada",
    codigoVigente: actual?.codigo ?? null,
    numeroVigente: actual?.numero ?? null,
    actor: lectura.actor.nombre,
  };
}

export interface Aportante {
  actorId: string;
  nombre: string;
  tipo: TipoActor;
  comprometidoCop: string;
  /** Si hoy existe constancia; si no, solo hay seguimiento. */
  hayConstancia: boolean;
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
        esAportanteNombrable(a.tipo) &&
        (compromisos.some((c) => c.actorId === a.actorId) ||
          asignaciones.some(
            (s) => s.actorId === a.actorId && s.estado !== "anulada",
          )),
    )
    .map((a) => {
      const comprometidoCop = suma(
        compromisos
          .filter((c) => c.actorId === a.actorId && c.estado === "vigente")
          .map((c) => String(c.montoCop)),
      );
      return {
        actorId: a.actorId,
        nombre: a.nombre,
        tipo: a.tipo,
        comprometidoCop,
        hayConstancia: BigInt(comprometidoCop) > 0n,
      };
    });
}
