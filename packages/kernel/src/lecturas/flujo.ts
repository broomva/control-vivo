/**
 * Flujo de los fondos del espacio de trabajo, en vivo: quién puso el dinero,
 * a qué rubro fue, qué proveedor lo recibe y hasta dónde llegó cada peso.
 * Solo lectura, en una instantánea consistente de PostgreSQL.
 *
 * Cada capa conserva el total comprometido: el dinero sin asignar pasa por
 * nodos "disponible" explícitos, así ninguna capa lo pierde. La única excepción
 * es un espacio cuyo total quedó por debajo de lo ya asignado (un retiro sin
 * respaldo): ahí las capas desde el rubro suman lo asignado.
 *
 * Dinero en pesos enteros (`bigint`), entregado como texto. Solo una parte
 * declarada persona jurídica aparece con nombre (`partePublica`, ontología);
 * las demás van juntas en el nodo «Personas naturales», sin nombre ni documento.
 */
import {
  bloqueoPorEstadoProveedor,
  partePublica,
  type RegistroParte,
} from "@control-vivo/ontology";
import type { Tx } from "../db";
import { conInstantanea } from "../db";
import { facturaCuentaComoFacturada, facturaEnRevision } from "./facturado";

export const CAPAS_FLUJO = [
  "aportante",
  "fondo",
  "rubro",
  "proveedor",
  "etapa",
] as const;
export type CapaFlujo = (typeof CAPAS_FLUJO)[number];

export interface NodoFlujo {
  /**
   * `<capa>:<slug>`. El slug nunca lleva un documento de identidad; dos
   * nombres que dan el mismo slug se distinguen con un contador (`-2`, `-3`).
   * Los nodos sin asignar de rubro y proveedor usan `_disponible`, que ningún
   * slug puede producir.
   */
  id: string;
  capa: CapaFlujo;
  etiqueta: string;
  valorCop: string;
}

export interface EnlaceFlujo {
  origen: string;
  destino: string;
  valorCop: string;
  /** Asignaciones detrás del enlace (compromisos en el primer tramo). */
  contratos: number;
}

export interface FlujoFondo {
  capas: CapaFlujo[];
  nodos: NodoFlujo[];
  enlaces: EnlaceFlujo[];
  /** Fecha del último evento de la espina, o la creación del espacio. */
  actualizadoEn: string;
  /** `seq` del último evento de la espina del espacio, como texto; null si no hay. */
  ultimoEvento: string | null;
}

/** Etapas, de la menos a la más avanzada, y luego el dinero retenido por un control. */
export const ETAPAS_FLUJO = [
  ["disponible", "Disponible"],
  ["asignado", "Asignado"],
  ["facturado", "Facturado"],
  ["recibido", "Recibido"],
  ["pagado", "Pagado"],
  ["en-revision", "En revisión"],
  ["bloqueado", "Bloqueado"],
] as const;
export type Etapa = (typeof ETAPAS_FLUJO)[number][0];

const PERSONAS_NATURALES = "personas-naturales";
const DISPONIBLE = "disponible";
/** Slug reservado: `slugFlujo` solo produce `[a-z0-9-]`, nunca `_`. */
const SIN_ASIGNAR = "_disponible";

export function slugFlujo(texto: string): string {
  const slug = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "sin-nombre" : slug;
}

const minimo = (a: bigint, b: bigint) => (a < b ? a : b);
const maximo = (a: bigint, b: bigint) => (a > b ? a : b);

/** Acumula valor y número de contratos por clave, en orden de llegada. */
class Acumulado<T> {
  readonly datos = new Map<string, T & { valor: bigint; contratos: number }>();
  sumar(clave: string, base: T, valor: bigint, contratos = 1) {
    if (valor <= 0n) return;
    const actual = this.datos.get(clave);
    if (actual) {
      actual.valor += valor;
      actual.contratos += contratos;
    } else {
      this.datos.set(clave, { ...base, valor, contratos });
    }
  }
}

/**
 * Slugs únicos dentro de una capa. La clave es el id persistido del actor o
 * proveedor: dos registros distintos nunca comparten nodo, aunque su
 * documento coincida. Ni la clave ni el documento llegan al slug.
 */
class Slugs {
  private readonly porClave = new Map<string, string>();
  private readonly ocupados: Set<string>;
  constructor(reservados: string[] = []) {
    this.ocupados = new Set(reservados);
  }
  para(clave: string, texto: string): string {
    const previo = this.porClave.get(clave);
    if (previo !== undefined) return previo;
    const base = slugFlujo(texto);
    let slug = base;
    for (let n = 2; this.ocupados.has(slug); n++) slug = `${base}-${n}`;
    this.ocupados.add(slug);
    this.porClave.set(clave, slug);
    return slug;
  }
}

/**
 * Identidad de un actor o proveedor en el flujo. El slug se reserva para
 * toda parte, publicable o no, así un homónimo no hereda un id cuando otra
 * parte cambia de visibilidad; el nodo se emite con nombre solo si
 * `partePublica` lo permite.
 */
function identidad(
  registro: RegistroParte,
  slugs: Slugs,
): { slug: string; etiqueta: string } {
  const slug = slugs.para(registro.id, registro.nombre);
  const parte = partePublica(registro);
  return parte.publica
    ? { slug, etiqueta: parte.nombre }
    : { slug: PERSONAS_NATURALES, etiqueta: parte.nombre };
}

/** El registro crudo de una fila: la decisión la toma solo la ontología. */
function registro(fila: {
  capa: "aportante" | "proveedor";
  id: string;
  nombre: string;
  tipo: unknown;
  verificacion: unknown;
}): RegistroParte {
  return fila.capa === "aportante"
    ? { clase: "aportante", id: fila.id, nombre: fila.nombre, tipo: fila.tipo }
    : {
        clase: "proveedor",
        id: fila.id,
        nombre: fila.nombre,
        verificacion: fila.verificacion,
      };
}

interface FilaAsignacion {
  id: string;
  rubro_id: string;
  actor_id: string;
  /** Texto escrito en la acción: quien publique lo pasa por un vocabulario fijo. */
  municipio: string;
  creado_en: Date;
  estado: "apartada" | "contratada" | "pagada";
  monto_cop: string;
  pagado_cop: string;
  proveedor_id: string;
  razon_social: string;
  verificacion: unknown;
  estado_proveedor: string;
  en_lista_restrictiva: boolean;
  esperada: string | null;
  recibida: string | null;
  facturado_cop: string;
  factura_en_revision_cop: string;
  alerta_revision: boolean;
}

/**
 * Reparte el monto de una asignación entre etapas: cada peso queda en la más
 * avanzada que alcanzó. Pagado ⊆ recibido ⊆ facturado ⊆ asignado; lo que no
 * avanzó y está retenido por un control va a "en revisión" o "bloqueado".
 */
export function etapasDeAsignacion(a: {
  montoCop: bigint;
  pagadoCop: bigint;
  /** Cantidades en milésimas; null si no hay recibidos. */
  esperada: bigint | null;
  recibida: bigint | null;
  facturadoCop: bigint;
  facturaEnRevisionCop: bigint;
  apartadaEnRevision: boolean;
  proveedorBloqueado: boolean;
}): Map<Etapa, bigint> {
  const monto = a.montoCop;
  const pagado = minimo(a.pagadoCop, monto);
  // Lo pagado ya fue facturado; lo recibido solo cuenta hasta lo facturado
  // con soporte validado: una factura retenida no avanza por un recibido.
  const hastaFacturado = maximo(pagado, minimo(monto, a.facturadoCop));
  const valorRecibido =
    a.esperada !== null && a.esperada > 0n && a.recibida !== null
      ? minimo(monto, (monto * a.recibida) / a.esperada)
      : 0n;
  const hastaRecibido = maximo(pagado, minimo(valorRecibido, hastaFacturado));
  const resto = monto - hastaFacturado;
  const etapas = new Map<Etapa, bigint>([
    ["pagado", pagado],
    ["recibido", hastaRecibido - pagado],
    ["facturado", hastaFacturado - hastaRecibido],
  ]);
  // Las facturas retenidas se reservan primero, también con el proveedor
  // bloqueado: así el tramo de facturas retenidas coincide con lo que el
  // tablero cuenta en revisión. La etapa "en revisión" del flujo puede ser
  // mayor: también lleva una reserva apartada que espera revisión sin
  // factura (por ejemplo, PROVEEDOR_ACTIVIDAD_AJENA).
  const enRevision = minimo(resto, a.facturaEnRevisionCop);
  if (a.proveedorBloqueado) {
    etapas.set("en-revision", enRevision);
    etapas.set("bloqueado", resto - enRevision);
  } else if (a.apartadaEnRevision) {
    etapas.set("en-revision", resto);
  } else {
    etapas.set("en-revision", enRevision);
    etapas.set("asignado", resto - enRevision);
  }
  return etapas;
}

/** Una asignación viva con el reparto de su monto entre etapas. */
export type AsignacionConEtapas = FilaAsignacion & {
  etapas: Map<Etapa, bigint>;
};

/**
 * Las asignaciones vivas del espacio, en orden de creación, cada una con sus
 * etapas (`etapasDeAsignacion`). Facturado y en revisión usan los predicados
 * compartidos con el tablero. La comparten el flujo y la Vista Ciudadana.
 */
export async function asignacionesConEtapas(
  tx: Tx,
  workspaceId: string,
): Promise<AsignacionConEtapas[]> {
  const { rows } = await tx.query<FilaAsignacion>(
    `select a.id, a.rubro_id, a.actor_id, a.municipio, a.creado_en, a.estado, a.monto_cop::text, a.pagado_cop::text,
            p.id as proveedor_id, p.razon_social, p.verificacion,
            p.estado as estado_proveedor, p.en_lista_restrictiva,
            rec.esperada, rec.recibida,
            coalesce(fac.facturado, 0)::text as facturado_cop,
            coalesce(fac.en_revision, 0)::text as factura_en_revision_cop,
            exists (
              select 1 from alertas al
               where al.workspace_id = a.workspace_id and al.nivel = 'revision'
                 and al.estado = 'abierta' and al.datos->>'asignacionId' = a.id::text
            ) as alerta_revision
       from asignaciones a
       join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
       left join lateral (
         select (max(r.cantidad_esperada) * 1000)::bigint::text as esperada,
                (sum(r.cantidad_recibida) * 1000)::bigint::text as recibida
           from recibidos r
          where r.workspace_id = a.workspace_id and r.asignacion_id = a.id
       ) rec on true
       left join lateral (
         select sum(f.monto_cop) filter (where ${facturaCuentaComoFacturada()}) as facturado,
                sum(f.monto_cop) filter (where ${facturaEnRevision()}) as en_revision
           from facturas f
          where f.workspace_id = a.workspace_id and f.asignacion_id = a.id
       ) fac on true
      where a.workspace_id = $1 and a.estado <> 'anulada'
      order by a.creado_en, a.id`,
    [workspaceId],
  );
  return rows.map((fila) => ({
    ...fila,
    etapas: etapasDeAsignacion({
      montoCop: BigInt(fila.monto_cop),
      pagadoCop: BigInt(fila.pagado_cop),
      esperada: fila.esperada === null ? null : BigInt(fila.esperada),
      recibida: fila.recibida === null ? null : BigInt(fila.recibida),
      facturadoCop: BigInt(fila.facturado_cop),
      facturaEnRevisionCop: BigInt(fila.factura_en_revision_cop),
      apartadaEnRevision: fila.estado === "apartada" && fila.alerta_revision,
      proveedorBloqueado:
        bloqueoPorEstadoProveedor(
          fila.estado_proveedor,
          fila.en_lista_restrictiva,
          "habilitado",
        ) !== null,
    }),
  }));
}

async function leerFlujo(
  tx: Tx,
  workspaceId: string,
): Promise<FlujoFondo | undefined> {
  const {
    rows: [ws],
  } = await tx.query<{
    nombre: string;
    total_comprometido_cop: string;
    creado_en: Date;
  }>(
    "select nombre, total_comprometido_cop::text, creado_en from workspaces where id = $1",
    [workspaceId],
  );
  if (!ws) return undefined;

  const aportes = await tx.query<{
    id: string;
    nombre: string;
    tipo: unknown;
    valor: string;
    compromisos: number;
  }>(
    `select a.id, a.nombre, a.tipo, sum(c.monto_cop)::text as valor, count(*)::int as compromisos
       from compromisos_presupuesto c
       join actores a on a.id = c.actor_id and a.workspace_id = c.workspace_id
      where c.workspace_id = $1 and c.estado = 'vigente'
      group by a.id, a.nombre, a.tipo
      order by sum(c.monto_cop) desc, a.nombre`,
    [workspaceId],
  );
  // Todos los actores y proveedores del espacio, en orden de registro: así el
  // contador de un nombre repetido no cambia cuando cambian los montos.
  const registrados = await tx.query<{
    capa: "aportante" | "proveedor";
    id: string;
    nombre: string;
    tipo: unknown;
    verificacion: unknown;
  }>(
    `select 'aportante' as capa, id, nombre, tipo, null::jsonb as verificacion, creado_en as registro
       from actores where workspace_id = $1
     union all
     select 'proveedor', id, razon_social, null, verificacion, inscrito_en
       from proveedores where workspace_id = $1
     order by registro, id`,
    [workspaceId],
  );
  const rubros = await tx.query<{ id: string; codigo: string; nombre: string }>(
    "select id, codigo, nombre from rubros where workspace_id = $1 order by codigo",
    [workspaceId],
  );
  const asignaciones = { rows: await asignacionesConEtapas(tx, workspaceId) };
  const {
    rows: [ultimo],
  } = await tx.query<{ ultimo_seq: string; creado_en: Date }>(
    // Ordena por la columna bigint, no por su texto: "9" > "46" como texto.
    `select seq::text as ultimo_seq, creado_en from spine_events
      where workspace_id = $1 order by spine_events.seq desc limit 1`,
    [workspaceId],
  );

  const total = BigInt(ws.total_comprometido_cop);
  const fondo = `fondo:${slugFlujo(ws.nombre)}`;
  const nodos = new Map<string, NodoFlujo & { valor: bigint }>();
  const enlaces = new Acumulado<{ origen: string; destino: string }>();
  const nodo = (capa: CapaFlujo, slug: string, etiqueta: string) => {
    const id = `${capa}:${slug}`;
    if (!nodos.has(id)) {
      nodos.set(id, { id, capa, etiqueta, valorCop: "0", valor: 0n });
    }
    return id;
  };
  const enlazar = (
    origen: string,
    destino: string,
    valor: bigint,
    contratos = 1,
  ) =>
    enlaces.sumar(
      `${origen}→${destino}`,
      { origen, destino },
      valor,
      contratos,
    );

  const slugsActores = new Slugs([PERSONAS_NATURALES]);
  const slugsProveedores = new Slugs([PERSONAS_NATURALES, SIN_ASIGNAR]);
  for (const r of registrados.rows) {
    identidad(
      registro(r),
      r.capa === "aportante" ? slugsActores : slugsProveedores,
    );
  }

  // Aportantes → fondo, por sus compromisos vigentes.
  for (const aporte of aportes.rows) {
    const { slug, etiqueta } = identidad(
      {
        clase: "aportante",
        id: aporte.id,
        nombre: aporte.nombre,
        tipo: aporte.tipo,
      },
      slugsActores,
    );
    enlazar(
      nodo("aportante", slug, etiqueta),
      fondo,
      BigInt(aporte.valor),
      aporte.compromisos,
    );
  }
  nodos.set(fondo, {
    id: fondo,
    capa: "fondo",
    etiqueta: ws.nombre,
    valorCop: "0",
    valor: total,
  });

  // Fondo → rubro → proveedor → etapa, por asignación.
  const slugsRubros = new Slugs([SIN_ASIGNAR]);
  const rubroPorId = new Map(
    rubros.rows.map((r) => [
      r.id,
      { nombre: r.nombre, slug: slugsRubros.para(r.id, r.codigo) },
    ]),
  );
  let asignado = 0n;
  for (const fila of asignaciones.rows) {
    const monto = BigInt(fila.monto_cop);
    asignado += monto;
    const rubro = rubroPorId.get(fila.rubro_id);
    const idRubro = nodo(
      "rubro",
      rubro?.slug ?? slugsRubros.para(fila.rubro_id, fila.rubro_id),
      rubro?.nombre ?? "Rubro",
    );
    const { slug, etiqueta } = identidad(
      {
        clase: "proveedor",
        id: fila.proveedor_id,
        nombre: fila.razon_social,
        verificacion: fila.verificacion,
      },
      slugsProveedores,
    );
    const idProveedor = nodo("proveedor", slug, etiqueta);
    enlazar(fondo, idRubro, monto);
    enlazar(idRubro, idProveedor, monto);
    const { etapas } = fila;
    for (const [etapa, etiquetaEtapa] of ETAPAS_FLUJO) {
      const valor = etapas.get(etapa) ?? 0n;
      if (valor > 0n) {
        enlazar(idProveedor, nodo("etapa", etapa, etiquetaEtapa), valor);
      }
    }
  }

  // Lo comprometido y sin asignar sigue por nodos "disponible" en cada capa.
  const disponible = total - asignado;
  if (disponible > 0n) {
    const idRubro = nodo("rubro", SIN_ASIGNAR, "Disponible, sin asignar");
    const idProveedor = nodo("proveedor", SIN_ASIGNAR, "Sin proveedor todavía");
    const idEtapa = nodo("etapa", DISPONIBLE, "Disponible");
    enlazar(fondo, idRubro, disponible, 0);
    enlazar(idRubro, idProveedor, disponible, 0);
    enlazar(idProveedor, idEtapa, disponible, 0);
  }

  // Valor de cada nodo: lo que entra (o lo que sale, en la primera capa).
  const lista = [...enlaces.datos.values()];
  for (const enlace of lista) {
    const destino = nodos.get(enlace.destino);
    if (destino && destino.capa !== "fondo") destino.valor += enlace.valor;
    const origen = nodos.get(enlace.origen);
    if (origen?.capa === "aportante") origen.valor += enlace.valor;
  }
  const ordenEtapa = new Map<string, number>(
    ETAPAS_FLUJO.map(([etapa], i) => [`etapa:${etapa}`, i]),
  );
  const ordenados = [...nodos.values()]
    .filter((n) => n.capa === "fondo" || n.valor > 0n)
    .sort((a, b) => {
      const capa = CAPAS_FLUJO.indexOf(a.capa) - CAPAS_FLUJO.indexOf(b.capa);
      if (capa !== 0) return capa;
      if (a.capa === "etapa") {
        return (ordenEtapa.get(a.id) ?? 0) - (ordenEtapa.get(b.id) ?? 0);
      }
      // Los "disponible" al final de su capa; los demás de mayor a menor valor.
      const disponibleA = a.id.endsWith(`:${SIN_ASIGNAR}`);
      const disponibleB = b.id.endsWith(`:${SIN_ASIGNAR}`);
      if (disponibleA !== disponibleB) return disponibleA ? 1 : -1;
      if (a.valor !== b.valor) return a.valor > b.valor ? -1 : 1;
      return a.etiqueta.localeCompare(b.etiqueta, "es");
    });

  return {
    capas: [...CAPAS_FLUJO],
    nodos: ordenados.map(({ valor, ...n }) => ({
      ...n,
      valorCop: valor.toString(),
    })),
    enlaces: lista.map((e) => ({
      origen: e.origen,
      destino: e.destino,
      valorCop: e.valor.toString(),
      contratos: e.contratos,
    })),
    actualizadoEn: (ultimo?.creado_en ?? ws.creado_en).toISOString(),
    ultimoEvento: ultimo?.ultimo_seq ?? null,
  };
}

/** Flujo de los fondos del espacio; undefined si el espacio no existe. */
export async function flujoDelFondo(
  workspaceId: string,
): Promise<FlujoFondo | undefined> {
  // Una sola instantánea para todas las consultas: las capas cuadran entre sí.
  return conInstantanea((tx) => leerFlujo(tx, workspaceId));
}
