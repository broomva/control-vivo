/**
 * La Vista Ciudadana con filtros, lista para mostrar. Las cifras y los
 * filtros vienen de `leerVistaPublica` del kernel; aquí solo se traducen a
 * palabras: etiquetas de etapa, el hecho que registró cada alerta, la frase
 * de la selección y los enlaces. Ninguna suma.
 *
 * Parámetros de la dirección (todos opcionales, combinables):
 *   - `aportante`: id de un aportante publicable.
 *   - `rubro`: código del rubro (por ejemplo `SALUD`).
 *   - `estado`: etapa del dinero (`ESTADOS`).
 *   - `compra`: id de una compra de la selección, abierta en detalle.
 */
import {
  type AlertaVista,
  type CompraVista,
  type EtapaVista,
  type FiltroVista,
  leerVistaPublica,
  type VistaPublica,
} from "@control-vivo/kernel";
import { municipioPublico } from "@/lib/constancia";
import { formatearCop } from "@/lib/formato";

export const PARAMETROS = ["aportante", "rubro", "estado", "compra"] as const;
export type Parametro = (typeof PARAMETROS)[number];
export type Seleccion = Partial<Record<Parametro, string>>;

/** Etapas del dinero: cada peso de una compra está en una sola. */
export const ESTADOS: Record<
  EtapaVista,
  { nombre: string; frase: string; significa: string; tono: string }
> = {
  asignado: {
    nombre: "Asignado",
    frase: "asignado y aún sin factura validada",
    significa:
      "Dinero apartado o contratado para una compra que todavía no tiene una factura con soporte validado.",
    tono: "bg-contratada",
  },
  facturado: {
    nombre: "Facturado",
    frase: "facturado con soporte validado y sin entrega registrada",
    significa:
      "La factura pasó las verificaciones (simuladas) y aún no hay una entrega registrada por ese valor.",
    tono: "bg-tinta-tenue",
  },
  recibido: {
    nombre: "Recibido",
    frase: "recibido y pendiente de pago",
    significa:
      "Hay factura validada y entrega registrada; falta girar el pago.",
    tono: "bg-ok",
  },
  pagado: {
    nombre: "Pagado",
    frase: "pagado",
    significa: "El pago se giró después de la factura y la entrega.",
    tono: "bg-pagada",
  },
  "en-revision": {
    nombre: "En revisión",
    frase: "retenido en revisión",
    significa:
      "Un control retuvo una factura o una compra hasta que una persona la revise. No es una sanción.",
    tono: "bg-revision",
  },
  bloqueado: {
    nombre: "Bloqueado",
    frase: "detenido por una regla",
    significa:
      "Una regla detuvo la operación antes de mover el dinero. Incluye los intentos que no llegaron a registrarse.",
    tono: "bg-bloqueo",
  },
};

/** El hecho que registra cada regla, sin el mensaje ni los datos guardados. */
const HECHOS: Record<string, string> = {
  CUPO_EXCEDIDO:
    "Se detuvo una asignación: superaba el cupo disponible del rubro.",
  RUBRO_CONGELADO:
    "Se detuvo una asignación: el rubro estaba sobre su tope y no admite gasto nuevo.",
  RUBRO_SOBRE_TOPE:
    "El rubro quedó sobre su tope después de un retiro de presupuesto.",
  RUBRO_DESCONGELADO: "El rubro recuperó el respaldo de sus asignaciones.",
  ASIGNADO_SUPERA_TOPE: "Lo asignado al rubro supera su tope.",
  FACTURA_DUPLICADA:
    "Se detuvo una factura: ya existía otra con el mismo emisor, número y tipo, o con el mismo CUFE.",
  EMISOR_NO_COINCIDE:
    "Se detuvo una factura: el emisor no corresponde al proveedor contratado.",
  FACTURADO_SUPERA_ASIGNADO:
    "Se detuvo una factura: el total facturado superaba el monto de la compra.",
  FACTURA_NO_COINCIDE_DIAN:
    "Se detuvo una factura: el emisor o el monto no coincide con la DIAN (consulta simulada).",
  FACTURA_NO_ENCONTRADA_DIAN:
    "Una factura quedó en revisión: su CUFE no figura en la DIAN (consulta simulada).",
  FACTURA_PARECIDA:
    "Una factura quedó en revisión: hay otra del mismo emisor por igual valor con hasta siete días de diferencia.",
  FACTURA_NO_LIBERADA:
    "Se detuvo un pago: la factura no estaba registrada o tenía una revisión pendiente.",
  SIN_RECIBIDO: "Se detuvo un pago: faltaba el registro de la entrega.",
  SIN_SALDO_PAGABLE:
    "Se detuvo un pago: no había saldo por pagar con las entregas registradas.",
  PAGO_SUPERA_ASIGNADO:
    "Se detuvo un pago: superaba el saldo pendiente de la compra.",
  PAGO_SUPERA_CONTRATADO:
    "Se detuvo un pago: superaba el saldo contratado del rubro.",
  ENTREGA_PARCIAL:
    "Se registró una entrega parcial; la parte pendiente queda retenida.",
  RECIBIDO_SUPERA_ESPERADO:
    "Se detuvo un registro de entrega: superaba la cantidad esperada.",
  SEGREGACION_DE_FUNCIONES:
    "Se detuvo una operación: quien solicitó o aprobó la compra no puede registrar su entrega ni girar su pago.",
  PROVEEDOR_ACTIVIDAD_AJENA:
    "Quedó en revisión: la actividad registrada del proveedor no corresponde al rubro.",
  PROVEEDOR_EN_REVISION:
    "La compra quedó en revisión porque el proveedor sigue en revisión.",
  PROVEEDOR_SIN_PRECALIFICAR:
    "Una factura quedó en revisión por el estado del proveedor.",
  PROVEEDOR_NO_HABILITADO:
    "Se detuvo una operación: el registro mercantil del proveedor no está habilitado (consulta simulada).",
  PROVEEDOR_LISTA_RESTRICTIVA:
    "Se detuvo la inscripción de un proveedor: figura en una lista restrictiva (consulta simulada).",
  PROVEEDOR_CON_ANTECEDENTES:
    "Un proveedor quedó en revisión: la fuente reporta antecedentes (consulta simulada).",
  EMPRESA_RECIENTE:
    "Un proveedor quedó en revisión: la empresa es de constitución reciente.",
  SIN_EXPERIENCIA:
    "Un proveedor quedó en revisión: no registra contratos previos.",
  SIN_BENEFICIARIOS_FINALES:
    "Un proveedor quedó en revisión: no declaró beneficiarios finales.",
  CAPACIDAD_FINANCIERA:
    "Quedó en revisión: la compra supera la última cifra financiera reportada del proveedor (consulta simulada).",
  PRECIO_SOBRE_REFERENCIA:
    "Quedó en revisión: el precio unitario supera la referencia de precios.",
  SOBRECOSTO:
    "Quedó en revisión: el precio unitario supera varias veces la mediana de referencia.",
  VERIFICACION_NO_DISPONIBLE:
    "Quedó en revisión: una verificación externa (simulada) no pudo completarse.",
};

const NIVELES: Record<
  AlertaVista["nivel"],
  { nombre: string; generico: string; punto: string }
> = {
  bloqueo: {
    nombre: "Bloqueo",
    generico: "Una regla detuvo una operación.",
    punto: "bg-bloqueo",
  },
  revision: {
    nombre: "Revisión",
    generico: "Una regla dejó una operación en revisión.",
    punto: "bg-revision",
  },
  aviso: {
    nombre: "Aviso",
    generico: "Una regla registró un aviso.",
    punto: "bg-aviso",
  },
};

const DIA = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeZone: "America/Bogota",
});

export function formatearDia(fecha: string): string {
  // Una fecha sin hora (facturas) es un día civil: se lee en UTC.
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ? new Intl.DateTimeFormat("es-CO", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(new Date(`${fecha}T00:00:00Z`))
    : DIA.format(new Date(fecha));
}

/** Referencia corta de una compra: el inicio de su id, que es opaco. */
export function referenciaCompra(compraId: string): string {
  return `C-${compraId.slice(0, 8).toUpperCase()}`;
}

export interface AlertaPublica {
  alertaId: string;
  nivel: AlertaVista["nivel"];
  nivelNombre: string;
  punto: string;
  regla: string;
  hecho: string;
  fecha: string;
  compra: string | null;
  compraId: string | null;
  rubro: string | null;
}

export interface CompraPublica
  extends Omit<CompraVista, "municipioRegistrado" | "recibido"> {
  referencia: string;
  municipio: string;
  /** «1.200 de 2.000» unidades; null si no hay entregas registradas. */
  entrega: string | null;
  alertas: AlertaPublica[];
}

export interface VistaCiudadana {
  vista: VistaPublica;
  seleccion: {
    aportante: string | null;
    rubro: string | null;
    estado: EtapaVista | null;
    compra: string | null;
  };
  /** La frase de la selección, y qué significa. */
  frase: string;
  significa: string[];
  avisos: string[];
  compras: CompraPublica[];
  alertas: AlertaPublica[];
}

function cantidad(milesimas: string): string {
  const valor = BigInt(milesimas);
  const entero = (valor / 1000n).toString();
  const resto = (valor % 1000n).toString().padStart(3, "0").replace(/0+$/, "");
  const agrupado = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return resto ? `${agrupado},${resto}` : agrupado;
}

function plural(n: number, uno: string, varios: string) {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** El enlace a `/` con la selección dada; omite lo vacío. */
export function enlaceVista(seleccion: Seleccion, ancla = "vista"): string {
  const params = new URLSearchParams();
  for (const p of PARAMETROS) {
    const valor = seleccion[p];
    if (valor) params.set(p, valor);
  }
  const query = params.toString();
  return `/${query ? `?${query}` : ""}${ancla ? `#${ancla}` : ""}`;
}

function primero(valor: string | string[] | undefined): string | null {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return v?.trim() ? v.trim() : null;
}

function alertaPublica(
  alerta: AlertaVista,
  rubros: Map<string, string>,
): AlertaPublica {
  const nivel = NIVELES[alerta.nivel];
  return {
    alertaId: alerta.alertaId,
    nivel: alerta.nivel,
    nivelNombre: nivel.nombre,
    punto: nivel.punto,
    regla: alerta.codigo,
    hecho: HECHOS[alerta.codigo] ?? nivel.generico,
    fecha: formatearDia(alerta.fecha),
    compra: alerta.compraId ? referenciaCompra(alerta.compraId) : null,
    compraId: alerta.compraId,
    rubro: alerta.rubroCodigo ? (rubros.get(alerta.rubroCodigo) ?? null) : null,
  };
}

/** La frase de la selección: qué se está mirando y cuánto es. */
function fraseDe(v: VistaPublica): string {
  const { aportante, rubro, estado } = v.filtro;
  const { compras, asignadoCop, enEstadoCop } = v.seleccion;
  if (!aportante && !rubro && !estado) {
    return `Todo el fondo: ${formatearCop(v.fondo.comprometidoCop)} comprometidos por los aportantes; ${formatearCop(v.fondo.asignadoCop)} asignados a ${plural(compras, "compra", "compras")} y ${formatearCop(v.fondo.disponibleCop)} aún sin asignar.`;
  }
  const sujeto = aportante
    ? `compras registradas a nombre de ${aportante.nombre}`
    : "compras";
  const donde = rubro ? ` en ${rubro.nombre}` : "";
  const etapa = estado ? ` con dinero ${ESTADOS[estado].frase}` : "";
  const aporte = aportante
    ? BigInt(aportante.comprometidoCop) > 0n
      ? `${aportante.nombre} tiene ${formatearCop(aportante.comprometidoCop)} comprometidos en el fondo común. `
      : `${aportante.nombre} no tiene hoy un compromiso vigente en el fondo. `
    : "";
  const { bloqueo, revision } = v.seleccion.alertas;
  const detenidos =
    estado === "bloqueado" && bloqueo > 0
      ? ` Las reglas detuvieron ${plural(bloqueo, "intento", "intentos")} antes de mover el dinero; están en «Alertas abiertas».`
      : estado === "en-revision" && revision > 0
        ? ` Hay ${plural(revision, "alerta de revisión abierta", "alertas de revisión abiertas")} en esta selección.`
        : "";
  if (compras === 0) {
    return `${aporte}No hay ${sujeto}${donde}${etapa}.${detenidos}`;
  }
  const base = aportante
    ? `${plural(compras, "compra registrada", "compras registradas")} a su nombre${donde}`
    : `${plural(compras, "compra", "compras")}${donde}`;
  const inicio = `${base[0].toUpperCase()}${base.slice(1)}`;
  if (estado) {
    return `${aporte}${inicio} ${compras === 1 ? "tiene" : "tienen"} dinero ${ESTADOS[estado].frase}: ${formatearCop(enEstadoCop ?? "0")} de ${formatearCop(asignadoCop)} asignados.${detenidos}`;
  }
  return `${aporte}${inicio} ${compras === 1 ? "suma" : "suman"} ${formatearCop(asignadoCop)} asignados.`;
}

/** Lee la vista con los parámetros de la dirección. */
export async function leerVistaCiudadana(
  workspaceId: string,
  parametros: Record<string, string | string[] | undefined>,
): Promise<VistaCiudadana | undefined> {
  const pedido: FiltroVista = {
    aportante: primero(parametros.aportante),
    rubro: primero(parametros.rubro),
    estado: primero(parametros.estado),
  };
  const vista = await leerVistaPublica(workspaceId, pedido);
  if (!vista) return undefined;

  const nombresRubro = new Map(
    vista.opciones.rubros.map((r) => [r.codigo, r.nombre]),
  );
  const alertas = vista.alertas.map((a) => alertaPublica(a, nombresRubro));
  const compras: CompraPublica[] = vista.compras.map(
    ({ municipioRegistrado, recibido, ...c }) => ({
      ...c,
      referencia: referenciaCompra(c.compraId),
      municipio: municipioPublico(municipioRegistrado),
      entrega: recibido
        ? `${cantidad(recibido.recibidaMilesimas)} de ${cantidad(recibido.esperadaMilesimas)}`
        : null,
      alertas: alertas.filter((a) => a.compraId === c.compraId),
    }),
  );
  const pedidaCompra = primero(parametros.compra);
  const compra =
    pedidaCompra && compras.some((c) => c.compraId === pedidaCompra)
      ? pedidaCompra
      : null;

  const { filtro } = vista;
  const significa: string[] = [];
  if (compra) {
    significa.push(
      `La compra ${referenciaCompra(compra)} está abierta abajo, con sus facturas, su entrega y sus alertas.`,
    );
  }
  if (filtro.aportante) {
    significa.push(
      "El aporte entra a un fondo común. Una compra queda «a nombre de» un aportante porque así se registró al crearla; no se rastrea qué pesos de cada aportante pagaron qué.",
    );
  }
  if (filtro.estado) significa.push(ESTADOS[filtro.estado].significa);
  const avisos: string[] = [];
  const nombres = { aportante: "aportante", rubro: "rubro", estado: "estado" };
  for (const d of filtro.ignorados) {
    avisos.push(
      `El ${nombres[d]} pedido en el enlace no corresponde a ninguno publicado; no se aplicó.`,
    );
  }
  if (pedidaCompra && !compra) {
    avisos.push(
      "La compra pedida en el enlace no está en esta selección; no se abrió.",
    );
  }

  return {
    vista,
    seleccion: {
      aportante: filtro.aportante?.actorId ?? null,
      rubro: filtro.rubro?.codigo ?? null,
      estado: filtro.estado,
      compra,
    },
    frase: fraseDe(vista),
    significa,
    avisos,
    compras,
    alertas,
  };
}
