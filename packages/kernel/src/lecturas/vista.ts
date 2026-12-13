/**
 * La Vista Ciudadana con filtros: dónde está el dinero del fondo y, si se
 * elige un aportante, un rubro o una etapa, dónde está esa parte. Solo
 * lectura, en una instantánea de PostgreSQL. Todas las cifras salen de aquí,
 * en pesos enteros (`bigint`) entregados como texto: la página no suma.
 *
 * Reglas de publicación:
 *   - Un aportante se nombra y se puede elegir solo si `nombrePublicable` lo
 *     permite con el `tipo` guardado. Uno que no, no es elegible: el filtro se
 *     ignora igual que un id inexistente, sin decir cuál de los dos es.
 *   - Un proveedor se nombra solo con `partePublica` (declaración explícita
 *     de persona jurídica); si no, «Personas naturales». Nunca el NIT ni el
 *     objeto del contrato.
 *   - Las facturas no llevan número, NIT ni CUFE: solo monto, fecha y estado.
 *   - Las alertas no llevan su mensaje ni sus datos: solo nivel, regla
 *     (código), fecha y a qué compra, rubro o aportante tocan.
 *   - El código de un rubro no sale de aquí: lo define el coordinador y puede
 *     llevar cualquier texto. Un rubro se elige y se enlaza por su `clave`,
 *     el slug de su nombre y 32 caracteres de la huella de su id (ver
 *     `clavesDeRubros`).
 *
 * Atribución: el aporte entra a un fondo común. Lo único que liga una compra
 * a un aportante es la columna `asignaciones.actor_id`, que registra a nombre
 * de quién se creó la asignación (la misma que usa el seguimiento del aporte).
 * No se rastrean pesos de un aportante hasta un pago.
 *
 * Facturado y en revisión usan los predicados compartidos con el tablero
 * (`facturaCuentaComoFacturada`, `facturaEnRevision`), y las etapas de cada
 * compra son las del flujo (`etapasDeAsignacion`).
 */
import { createHash } from "node:crypto";
import {
  ACCIONES,
  buscarAccion,
  estadoCupo,
  nombrePublicable,
  partePublica,
  type Tablero,
  type TipoActor,
} from "@control-vivo/ontology";
import { conInstantanea, type Tx } from "../db";
import { leerTableroEn } from "../tablero";
import { facturaCuentaComoFacturada, facturaEnRevision } from "./facturado";
import {
  type AsignacionConEtapas,
  asignacionesConEtapas,
  ETAPAS_FLUJO,
  type Etapa,
  slugFlujo,
} from "./flujo";
import { type MetricaReto, metricaDelReto } from "./metrica";

/** Etapas que se pueden elegir: todas las del flujo menos «disponible». */
export const ETAPAS_VISTA = ETAPAS_FLUJO.filter(
  ([etapa]) => etapa !== "disponible",
).map(([etapa]) => etapa) as Exclude<Etapa, "disponible">[];
export type EtapaVista = (typeof ETAPAS_VISTA)[number];

export interface FiltroVista {
  /** Id del aportante; solo cuenta si es un aportante publicable del espacio. */
  aportante?: string | null;
  /** Clave pública del rubro (`clavesDeRubros`), nunca su código. */
  rubro?: string | null;
  estado?: string | null;
}

export type DimensionFiltro = "aportante" | "rubro" | "estado";

export type MontosPorEtapa = Record<EtapaVista, string>;

export interface FacturaVista {
  /** Solo para la interfaz (llave de React): el orden de registro. */
  orden: number;
  montoCop: string;
  fecha: string;
  /** Con soporte validado (cuenta como facturado), retenida o rechazada. */
  estado: "validada" | "en_revision" | "rechazada" | "anulada";
}

export interface CompraVista {
  /** Id de la asignación: opaco, no deriva de ningún texto. */
  compraId: string;
  creadaEn: string;
  rubroClave: string;
  rubroNombre: string;
  /** Texto registrado; quien publique lo pasa por el vocabulario DIVIPOLA. */
  municipioRegistrado: string;
  proveedor: { nombre: string; publico: boolean };
  /** A nombre de quién se registró la compra (`asignaciones.actor_id`). */
  aportante: { nombre: string; publico: boolean };
  aprobada: boolean;
  montoCop: string;
  etapas: MontosPorEtapa;
  facturas: FacturaVista[];
  /** Cantidades recibidas y esperadas en milésimas; null si no hay recibidos. */
  recibido: { esperadaMilesimas: string; recibidaMilesimas: string } | null;
  pagadoCop: string;
}

export interface AlertaVista {
  alertaId: string;
  nivel: "bloqueo" | "revision" | "aviso";
  /** La regla que la produjo. */
  codigo: string;
  /** La acción del evento que la registró (`action_id`); null sin evento. */
  accion: string | null;
  /** La decisión registrada de ese evento; null sin evento. */
  decision: "permitido" | "revision" | "bloqueado" | null;
  fecha: string;
  compraId: string | null;
  rubroClave: string | null;
}

export interface GrupoRubro {
  /** Id persistido: solo para cruzar con el tablero en el servidor. */
  rubroId: string;
  clave: string;
  nombre: string;
  frente: string;
  compras: number;
  asignadoCop: string;
  etapas: MontosPorEtapa;
}

export interface VistaPublica {
  emergencia: string;
  actualizadoEn: string;
  fondo: {
    comprometidoCop: string;
    asignadoCop: string;
    /** Comprometido y aún sin asignar; cero si un retiro lo dejó negativo. */
    disponibleCop: string;
  };
  opciones: {
    aportantes: {
      actorId: string;
      nombre: string;
      tipo: TipoActor;
      comprometidoCop: string;
      /** Si hoy tiene compromiso vigente positivo (hay constancia de aporte). */
      hayConstancia: boolean;
    }[];
    rubros: { clave: string; nombre: string; frente: string }[];
    estados: EtapaVista[];
  };
  /** El filtro que de verdad se aplicó; lo no reconocido va en `ignorados`. */
  filtro: {
    aportante: {
      actorId: string;
      nombre: string;
      comprometidoCop: string;
    } | null;
    rubro: { rubroId: string; clave: string; nombre: string } | null;
    estado: EtapaVista | null;
    ignorados: DimensionFiltro[];
  };
  seleccion: {
    compras: number;
    asignadoCop: string;
    etapas: MontosPorEtapa;
    /** Monto de la selección en la etapa elegida; null sin etapa. */
    enEstadoCop: string | null;
    /** Alertas abiertas de la selección, por nivel. */
    alertas: Record<AlertaVista["nivel"], number>;
  };
  /** La métrica de éxito del reto sobre las compras de la selección. */
  metrica: MetricaReto;
  porRubro: GrupoRubro[];
  compras: CompraVista[];
  alertas: AlertaVista[];
}

function ceros(): Record<EtapaVista, bigint> {
  return Object.fromEntries(ETAPAS_VISTA.map((e) => [e, 0n])) as Record<
    EtapaVista,
    bigint
  >;
}

function texto(montos: Record<EtapaVista, bigint>): MontosPorEtapa {
  return Object.fromEntries(
    ETAPAS_VISTA.map((e) => [e, montos[e].toString()]),
  ) as MontosPorEtapa;
}

function sumarEtapas(
  destino: Record<EtapaVista, bigint>,
  compra: AsignacionConEtapas,
) {
  for (const e of ETAPAS_VISTA) destino[e] += compra.etapas.get(e) ?? 0n;
}

/** Campos de un pedido que pueden ligar una alerta a una compra, un rubro o un aportante. */
export const CAMPOS_DEL_PEDIDO = [
  "asignacionId",
  "facturaId",
  "rubroId",
  "actorId",
] as const;
export type CampoDelPedido = (typeof CAMPOS_DEL_PEDIDO)[number];

/**
 * Los campos de `CAMPOS_DEL_PEDIDO` que el contrato de entrada de la acción
 * (en la ontología) exige. Solo esos se leen del pedido guardado: un campo que
 * el contrato no declara puede venir crudo en el pedido y no dice nada.
 */
export function camposExigidos(accionId: string): CampoDelPedido[] {
  const forma = (
    buscarAccion(accionId)?.entrada as
      | {
          shape?: Record<
            string,
            { safeParse(v: unknown): { success: boolean } }
          >;
        }
      | undefined
  )?.shape;
  if (!forma) return [];
  return CAMPOS_DEL_PEDIDO.filter(
    (campo) => forma[campo] && !forma[campo].safeParse(undefined).success,
  );
}

/**
 * El sujeto de una acción, por el id que su contrato exige: `asignacionId`
 * es una compra; `facturaId`, una factura. Sin ninguno, la acción no tiene
 * sujeto y su alerta se liga solo por sus propios datos. Una acción que
 * exigiera los dos debe declarar su sujeto en la ontología antes de leerse aquí.
 */
export function sujetoDeAccion(accionId: string): "compra" | "factura" | null {
  const campos = camposExigidos(accionId);
  const compra = campos.includes("asignacionId");
  const factura = campos.includes("facturaId");
  if (compra && factura) {
    throw new Error(
      `${accionId} exige asignacionId y facturaId: declare su sujeto en la ontología.`,
    );
  }
  return compra ? "compra" : factura ? "factura" : null;
}

function accionesQueExigen(campo: CampoDelPedido): string[] {
  return ACCIONES.map((a) => a.id).filter((id) =>
    camposExigidos(id).includes(campo),
  );
}

/** Huella de un id persistido: SHA-256 en hexadecimal (64 caracteres). */
export type Huella = (id: string) => string;
export const huellaSha256: Huella = (id) =>
  createHash("sha256").update(id.toLowerCase()).digest("hex");

/**
 * Caracteres hexadecimales de la huella en la clave: 32 (128 bits), fijos.
 * Producir a propósito otra fila con los mismos 32 exige del orden de 2^64
 * evaluaciones de SHA-256 aun eligiendo los ids a mano (cumpleaños), y los
 * ids los genera PostgreSQL. Por eso la clave no depende de ninguna otra fila.
 */
export const LARGO_HUELLA = 32;

function huellaCorta(id: string, huella: Huella): string {
  return huella(id).slice(0, LARGO_HUELLA);
}

/**
 * La clave pública de cada rubro: `<slug del nombre>-<h>`, con `h` los
 * primeros 32 caracteres de la huella de su id. Es función de la fila sola:
 * ni otro rubro ni un cambio de nombre la mueven, porque se resuelve solo por
 * `h` y por igualdad exacta (`rubroDeClave`); el slug es decoración. Si dos
 * rubros llegaran a compartir `h`, la lectura falla en vez de cambiar en
 * silencio lo que elige un enlace.
 */
export function clavesDeRubros(
  rubros: readonly { id: string; nombre: string }[],
  huella: Huella = huellaSha256,
): Map<string, string> {
  const claves = new Map<string, string>();
  const vistas = new Map<string, string>();
  for (const r of rubros) {
    const h = huellaCorta(r.id, huella);
    const otro = vistas.get(h);
    if (otro !== undefined && otro !== r.id) {
      throw new Error(
        `Dos rubros comparten la huella ${h}: ${otro} y ${r.id}.`,
      );
    }
    vistas.set(h, r.id);
    claves.set(r.id, `${slugFlujo(r.nombre)}-${h}`);
  }
  return claves;
}

/**
 * El rubro de una clave: el texto después del último guion debe ser,
 * exactamente, los 32 caracteres de la huella de un rubro. Otra longitud u
 * otro valor no eligen nada.
 */
export function rubroDeClave(
  clave: string,
  rubros: readonly { id: string }[],
  huella: Huella = huellaSha256,
): string | undefined {
  const parte = new RegExp(`-([0-9a-f]{${LARGO_HUELLA}})$`).exec(
    clave.trim().toLowerCase(),
  )?.[1];
  if (!parte) return undefined;
  return rubros.find((r) => huellaCorta(r.id, huella) === parte)?.id;
}

/** Un nombre sin una letra ni un número se muestra con una etiqueta visible. */
const RUBRO_SIN_NOMBRE = "Rubro sin nombre";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un texto de JSON como uuid si tiene la forma de uno; si no, null. */
function comoUuid(expresion: string): string {
  return `(case when (${expresion}) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (${expresion})::uuid end)`;
}

async function leer(
  tx: Tx,
  workspaceId: string,
  pedido: FiltroVista,
): Promise<VistaPublica | undefined> {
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

  const actores = await tx.query<{
    id: string;
    nombre: string;
    tipo: unknown;
    comprometido: string;
    con_registro: boolean;
  }>(
    `select ac.id, ac.nombre, ac.tipo,
            coalesce((select sum(c.monto_cop) from compromisos_presupuesto c
                       where c.workspace_id = ac.workspace_id and c.actor_id = ac.id
                         and c.estado = 'vigente'), 0)::text as comprometido,
            (exists (select 1 from compromisos_presupuesto c
                      where c.workspace_id = ac.workspace_id and c.actor_id = ac.id)
             or exists (select 1 from asignaciones s
                         where s.workspace_id = ac.workspace_id and s.actor_id = ac.id
                           and s.estado <> 'anulada')) as con_registro
       from actores ac where ac.workspace_id = $1
      order by ac.nombre, ac.id`,
    [workspaceId],
  );
  // El código no se lee: lo que no sale de la base no puede filtrarse.
  const rubros = await tx.query<{
    id: string;
    nombre: string;
    frente: string;
    tope_bps: number;
    apartada_cop: string;
    contratada_cop: string;
    pagada_cop: string;
  }>(
    `select id, nombre, frente, tope_bps, apartada_cop::text,
            contratada_cop::text, pagada_cop::text
       from rubros where workspace_id = $1
      order by es_reserva, urgencia, nombre, id`,
    [workspaceId],
  );
  // La clave sale del nombre guardado; la etiqueta visible, después.
  const claves = clavesDeRubros(rubros.rows);
  for (const r of rubros.rows) {
    if (!/[\p{L}\p{N}]/u.test(r.nombre)) r.nombre = RUBRO_SIN_NOMBRE;
  }
  const asignaciones = await asignacionesConEtapas(tx, workspaceId);
  const facturas = await tx.query<{
    asignacion_id: string;
    monto_cop: string;
    fecha: string;
    validada: boolean;
    en_revision: boolean;
    rechazada: boolean;
  }>(
    `select f.asignacion_id, f.monto_cop::text, f.fecha::text,
            ${facturaCuentaComoFacturada("f", "a")} as validada,
            ${facturaEnRevision("f", "a")} as en_revision,
            (f.estado = 'rechazada') as rechazada
       from facturas f
       join asignaciones a on a.id = f.asignacion_id and a.workspace_id = f.workspace_id
      where f.workspace_id = $1
      order by f.creado_en, f.id`,
    [workspaceId],
  );
  // A qué compra, rubro y aportante toca cada alerta abierta. Los ids se
  // comparan como uuid validados, nunca como texto.
  //   1. Los datos de la propia alerta mandan. Con dos ids en ellos, primero
  //      el del sujeto de la acción (`sujetoDeAccion`).
  //   2. Si los datos no ligan, el pedido guardado, pero solo en los campos
  //      que el contrato de la acción exige (`camposExigidos`): un id que el
  //      contrato no declara puede venir crudo en el pedido y no cuenta.
  //   3. Sin evento, o una acción sin esos campos: solo los datos.
  const alertas = await tx.query<{
    id: string;
    nivel: AlertaVista["nivel"];
    codigo: string;
    creado_en: Date;
    accion: string | null;
    decision: AlertaVista["decision"];
    asignacion_id: string | null;
    rubro_id: string | null;
    actor_id: string | null;
  }>(
    `with base as (
       select al.id, al.nivel, al.codigo, al.creado_en,
              e.action_id as accion, e.decision,
              (e.action_id = any($3::text[])) as sujeto_factura,
              ${comoUuid("al.datos->>'asignacionId'")} as datos_compra,
              fd.asignacion_id as datos_factura,
              case when e.action_id = any($2::text[])
                   then ${comoUuid("e.payload->>'asignacionId'")} end as pedido_compra,
              fp.asignacion_id as pedido_factura,
              ${comoUuid("al.datos->>'rubroId'")} as datos_rubro,
              case when e.action_id = any($4::text[])
                   then ${comoUuid("e.payload->>'rubroId'")} end as pedido_rubro,
              ${comoUuid("al.datos->>'actorId'")} as datos_actor,
              case when e.action_id = any($5::text[])
                   then ${comoUuid("e.payload->>'actorId'")} end as pedido_actor
         from alertas al
         left join spine_events e on e.id = al.evento_id and e.workspace_id = al.workspace_id
         left join facturas fd on fd.workspace_id = al.workspace_id
               and fd.id = ${comoUuid("al.datos->>'facturaId'")}
         left join facturas fp on fp.workspace_id = al.workspace_id
               and e.action_id = any($3::text[])
               and fp.id = ${comoUuid("e.payload->>'facturaId'")}
        where al.workspace_id = $1 and al.estado = 'abierta'
     ),
     sujetos as (
       select b.*,
              case when b.sujeto_factura
                   then coalesce(b.datos_factura, b.datos_compra, b.pedido_factura)
                   else coalesce(b.datos_compra, b.datos_factura, b.pedido_compra)
              end as asignacion,
              coalesce(b.datos_rubro, b.pedido_rubro) as rubro,
              coalesce(b.datos_actor, b.pedido_actor) as actor
         from base b
     )
     select b.id, b.nivel, b.codigo, b.creado_en, b.accion, b.decision,
            s.id as asignacion_id,
            coalesce(s.rubro_id, r.id) as rubro_id,
            coalesce(s.actor_id, ac.id) as actor_id
       from sujetos b
       left join asignaciones s on s.workspace_id = $1 and s.id = b.asignacion
       left join rubros r on r.workspace_id = $1 and r.id = b.rubro
       left join actores ac on ac.workspace_id = $1 and ac.id = b.actor
      order by b.creado_en, b.id`,
    [
      workspaceId,
      accionesQueExigen("asignacionId"),
      accionesQueExigen("facturaId"),
      accionesQueExigen("rubroId"),
      accionesQueExigen("actorId"),
    ],
  );
  const {
    rows: [ultimo],
  } = await tx.query<{ creado_en: Date }>(
    `select creado_en from spine_events where workspace_id = $1
      order by seq desc limit 1`,
    [workspaceId],
  );

  // --- Opciones y filtro ------------------------------------------------------
  const elegibles = actores.rows.filter(
    (a) =>
      a.con_registro &&
      nombrePublicable({
        clase: "aportante",
        id: a.id,
        nombre: a.nombre,
        tipo: a.tipo,
      }),
  );
  const ignorados: DimensionFiltro[] = [];
  const pedidoAportante = pedido.aportante?.trim() || null;
  const aportante = pedidoAportante
    ? elegibles.find(
        (a) =>
          UUID.test(pedidoAportante) &&
          a.id.toLowerCase() === pedidoAportante.toLowerCase(),
      )
    : undefined;
  if (pedidoAportante && !aportante) ignorados.push("aportante");
  const claveDe = (rubroId: string) => claves.get(rubroId) as string;
  const pedidoRubro = pedido.rubro?.trim() || null;
  const idRubro = pedidoRubro
    ? rubroDeClave(pedidoRubro, rubros.rows)
    : undefined;
  const rubro = idRubro ? rubros.rows.find((r) => r.id === idRubro) : undefined;
  if (pedidoRubro && !rubro) ignorados.push("rubro");
  const pedidoEstado = pedido.estado?.trim() || null;
  const estado = (ETAPAS_VISTA as string[]).includes(pedidoEstado ?? "")
    ? (pedidoEstado as EtapaVista)
    : null;
  if (pedidoEstado && !estado) ignorados.push("estado");

  // --- Compras de la selección ------------------------------------------------
  const rubroPorId = new Map(rubros.rows.map((r) => [r.id, r]));
  const actorPorId = new Map(actores.rows.map((a) => [a.id, a]));
  const facturasPorCompra = new Map<string, FacturaVista[]>();
  for (const f of facturas.rows) {
    const lista = facturasPorCompra.get(f.asignacion_id) ?? [];
    lista.push({
      orden: lista.length + 1,
      montoCop: f.monto_cop,
      fecha: f.fecha,
      estado: f.validada
        ? "validada"
        : f.en_revision
          ? "en_revision"
          : f.rechazada
            ? "rechazada"
            : "anulada",
    });
    facturasPorCompra.set(f.asignacion_id, lista);
  }

  let asignadoFondo = 0n;
  for (const a of asignaciones) asignadoFondo += BigInt(a.monto_cop);
  const enSeleccion = (a: AsignacionConEtapas) =>
    (!aportante || a.actor_id === aportante.id) &&
    (!rubro || a.rubro_id === rubro.id) &&
    (!estado || (a.etapas.get(estado) ?? 0n) > 0n);
  const seleccion = asignaciones.filter(enSeleccion);
  // Congelado al leer: el mismo cálculo del tablero (`estadoCupo`).
  const totalFondo = BigInt(ws.total_comprometido_cop);
  const congelados = new Set(
    rubros.rows
      .filter(
        (r) =>
          estadoCupo(totalFondo, {
            topeBps: r.tope_bps,
            apartadaCop: BigInt(r.apartada_cop),
            contratadaCop: BigInt(r.contratada_cop),
            pagadaCop: BigInt(r.pagada_cop),
          }).congelado,
      )
      .map((r) => r.id),
  );
  // Las facturas validadas de cada compra, una por una: la meta aplica la
  // regla del giro factura por factura.
  const facturasValidadas = new Map<string, bigint[]>();
  for (const f of facturas.rows) {
    if (!f.validada) continue;
    const lista = facturasValidadas.get(f.asignacion_id) ?? [];
    lista.push(BigInt(f.monto_cop));
    facturasValidadas.set(f.asignacion_id, lista);
  }
  const idsSeleccion = new Set(seleccion.map((a) => a.id));

  const etapas = ceros();
  let asignado = 0n;
  const grupos = new Map<
    string,
    { compras: number; asignado: bigint; etapas: Record<EtapaVista, bigint> }
  >();
  for (const a of seleccion) {
    asignado += BigInt(a.monto_cop);
    sumarEtapas(etapas, a);
    const grupo = grupos.get(a.rubro_id) ?? {
      compras: 0,
      asignado: 0n,
      etapas: ceros(),
    };
    grupo.compras += 1;
    grupo.asignado += BigInt(a.monto_cop);
    sumarEtapas(grupo.etapas, a);
    grupos.set(a.rubro_id, grupo);
  }

  const compras: CompraVista[] = seleccion.map((a) => {
    const r = rubroPorId.get(a.rubro_id);
    const actor = actorPorId.get(a.actor_id);
    const proveedor = partePublica({
      clase: "proveedor",
      id: a.proveedor_id,
      nombre: a.razon_social,
      verificacion: a.verificacion,
    });
    const parte = actor
      ? partePublica({
          clase: "aportante",
          id: actor.id,
          nombre: actor.nombre,
          tipo: actor.tipo,
        })
      : { nombre: "Personas naturales", publica: false };
    const montos = ceros();
    sumarEtapas(montos, a);
    return {
      compraId: a.id,
      creadaEn: a.creado_en.toISOString(),
      rubroClave: r ? claveDe(r.id) : "",
      rubroNombre: r?.nombre ?? "Rubro",
      municipioRegistrado: a.municipio,
      proveedor: { nombre: proveedor.nombre, publico: proveedor.publica },
      aportante: { nombre: parte.nombre, publico: parte.publica },
      aprobada: a.estado !== "apartada",
      montoCop: a.monto_cop,
      etapas: texto(montos),
      facturas: facturasPorCompra.get(a.id) ?? [],
      recibido:
        a.esperada === null || a.recibida === null
          ? null
          : { esperadaMilesimas: a.esperada, recibidaMilesimas: a.recibida },
      pagadoCop: a.pagado_cop,
    };
  });

  // --- Alertas de la selección ------------------------------------------------
  // Con un aportante o un rubro elegido, solo las que lo tocan. Con una
  // etapa, las de las compras de la selección; además, en «bloqueado», todo
  // bloqueo (un intento detenido no movió dinero, aunque toque otra compra)
  // y, en «en revisión», las revisiones que no tocan ninguna compra.
  const alertasVista: AlertaVista[] = alertas.rows
    .filter((al) => {
      if (aportante && al.actor_id !== aportante.id) return false;
      if (rubro && al.rubro_id !== rubro.id) return false;
      if (!estado) return true;
      if (estado === "bloqueado" && al.nivel === "bloqueo") return true;
      if (al.asignacion_id) return idsSeleccion.has(al.asignacion_id);
      return estado === "en-revision" && al.nivel === "revision";
    })
    .map((al) => ({
      alertaId: al.id,
      nivel: al.nivel,
      codigo: al.codigo,
      accion: al.accion,
      decision: al.decision,
      fecha: al.creado_en.toISOString(),
      compraId: al.asignacion_id,
      rubroClave:
        al.rubro_id && rubroPorId.has(al.rubro_id)
          ? claveDe(al.rubro_id)
          : null,
    }));

  const total = BigInt(ws.total_comprometido_cop);
  const disponible = total - asignadoFondo;
  return {
    emergencia: ws.nombre,
    actualizadoEn: (ultimo?.creado_en ?? ws.creado_en).toISOString(),
    fondo: {
      comprometidoCop: total.toString(),
      asignadoCop: asignadoFondo.toString(),
      disponibleCop: (disponible > 0n ? disponible : 0n).toString(),
    },
    opciones: {
      aportantes: elegibles.map((a) => ({
        actorId: a.id,
        nombre: a.nombre,
        tipo: a.tipo as TipoActor,
        comprometidoCop: a.comprometido,
        hayConstancia: BigInt(a.comprometido) > 0n,
      })),
      rubros: rubros.rows.map((r) => ({
        clave: claveDe(r.id),
        nombre: r.nombre,
        frente: r.frente,
      })),
      estados: [...ETAPAS_VISTA],
    },
    filtro: {
      aportante: aportante
        ? {
            actorId: aportante.id,
            nombre: aportante.nombre,
            comprometidoCop: aportante.comprometido,
          }
        : null,
      rubro: rubro
        ? { rubroId: rubro.id, clave: claveDe(rubro.id), nombre: rubro.nombre }
        : null,
      estado,
      ignorados,
    },
    seleccion: {
      compras: seleccion.length,
      asignadoCop: asignado.toString(),
      etapas: texto(etapas),
      enEstadoCop: estado ? etapas[estado].toString() : null,
      alertas: {
        bloqueo: alertasVista.filter((a) => a.nivel === "bloqueo").length,
        revision: alertasVista.filter((a) => a.nivel === "revision").length,
        aviso: alertasVista.filter((a) => a.nivel === "aviso").length,
      },
    },
    porRubro: rubros.rows
      .filter((r) => grupos.has(r.id))
      .map((r) => {
        const g = grupos.get(r.id) as NonNullable<
          ReturnType<typeof grupos.get>
        >;
        return {
          rubroId: r.id,
          clave: claveDe(r.id),
          nombre: r.nombre,
          frente: r.frente,
          compras: g.compras,
          asignadoCop: g.asignado.toString(),
          etapas: texto(g.etapas),
        };
      }),
    metrica: metricaDelReto(
      seleccion.map((a) => ({
        ...a,
        facturasValidadasCop: facturasValidadas.get(a.id) ?? [],
      })),
      congelados,
    ),
    compras,
    alertas: alertasVista,
  };
}

export interface PaginaPublica {
  tablero: Tablero;
  resumen: { intentosBloqueados: number; ultimaAccion: string | null };
  vista: VistaPublica;
}

/**
 * Todo lo que la página pública muestra, en UNA instantánea: el tablero
 * (total, cupos, alertas abiertas), el resumen de la espina y la vista
 * filtrada. Así ninguna respuesta muestra dos totales del fondo distintos.
 */
export async function leerPaginaPublica(
  workspaceId: string,
  filtro: FiltroVista = {},
): Promise<PaginaPublica | undefined> {
  return conInstantanea((tx) => leerPaginaPublicaEn(tx, workspaceId, filtro));
}

/**
 * La misma página dentro de una instantánea abierta por quien llama, para
 * que otras consultas del mismo turno vean el mismo momento (el agente).
 */
export async function leerPaginaPublicaEn(
  tx: Tx,
  workspaceId: string,
  filtro: FiltroVista = {},
): Promise<PaginaPublica | undefined> {
  const tablero = await leerTableroEn(tx, workspaceId);
  if (!tablero) return undefined;
  const vista = await leer(tx, workspaceId, filtro);
  const {
    rows: [espina],
  } = await tx.query<{ bloqueados: number; ultima: Date | null }>(
    `select count(*) filter (where decision = 'bloqueado')::int as bloqueados,
              max(creado_en) as ultima
         from spine_events where workspace_id = $1`,
    [workspaceId],
  );
  if (!vista) return undefined;
  return {
    tablero,
    resumen: {
      intentosBloqueados: espina.bloqueados,
      ultimaAccion: espina.ultima ? espina.ultima.toISOString() : null,
    },
    vista,
  };
}

/** La Vista Ciudadana filtrada; undefined si el espacio no existe. */
export async function leerVistaPublica(
  workspaceId: string,
  filtro: FiltroVista = {},
): Promise<VistaPublica | undefined> {
  return conInstantanea((tx) => leer(tx, workspaceId, filtro));
}
