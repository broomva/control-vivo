/**
 * La Vista Ciudadana con filtros, lista para mostrar. Las cifras y los
 * filtros vienen de `leerVistaPublica` del kernel; aquí solo se traducen a
 * palabras: etiquetas de etapa, el hecho que registró cada alerta, la frase
 * de la selección y los enlaces. Ninguna suma.
 *
 * Parámetros de la dirección (todos opcionales, combinables):
 *   - `aportante`: id de un aportante publicable.
 *   - `rubro`: clave pública del rubro, `<slug del nombre>-<huella>` (por
 *     ejemplo `salud-1a2b3c4d`). Se toma de `vista.opciones.rubros[].clave`;
 *     no se construye a mano. Se resuelve solo por la huella. Nunca el código.
 *   - `estado`: etapa del dinero (`ESTADOS`).
 *   - `compra`: id de una compra de la selección, abierta en detalle.
 */
import {
  type AlertaVista,
  type CompraVista,
  type EtapaVista,
  type FiltroVista,
  leerPaginaPublica,
  type PaginaPublica,
  type VistaPublica,
} from "@control-vivo/kernel";
import type { Tablero } from "@control-vivo/ontology";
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
    frase: "asignado que aún no cubre una factura validada",
    significa:
      "Pesos apartados o contratados que todavía no cubre una factura con soporte validado. Una misma compra puede tener otra parte ya facturada.",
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

/**
 * La condición que verifica cada regla, redactada para ser cierta en todo uso
 * del código, en cualquier acción y con cualquier decisión. El resultado (se
 * detuvo, quedó en revisión, se registró) no sale de aquí: sale de la
 * decisión registrada del evento. Estos códigos son el conjunto conocido: un
 * código fuera de él no se publica (ver `REGLA_NO_CATALOGADA`).
 */
export const CONDICIONES: Readonly<Record<string, string>> = {
  // Presupuesto, cupo y topes.
  ACTOR_DUPLICADO: "ya había un actor registrado con ese documento",
  ACTOR_NO_ENCONTRADO:
    "el aportante indicado no estaba registrado en el espacio",
  COMPROMISO_NO_VIGENTE: "no había un compromiso vigente con ese identificador",
  TOTAL_FUERA_DE_RANGO: "el total comprometido superaba el máximo admitido",
  RUBRO_DUPLICADO: "ya había un rubro con el mismo código interno",
  RUBRO_NO_ENCONTRADO: "el rubro indicado no pertenecía al espacio",
  REPARTO_INVALIDO: "el reparto de porcentajes entre rubros no era válido",
  TRASLADO_INVALIDO: "el traslado de porcentaje entre rubros no era válido",
  PISO_PROTEGIDO:
    "el nuevo tope quedaba por debajo del piso protegido del rubro",
  TOPE_BAJO_LO_USADO: "el nuevo tope no cubría lo ya asignado en el rubro",
  CUPO_EXCEDIDO: "el monto superaba el cupo disponible del rubro",
  RUBRO_CONGELADO: "el rubro estaba sobre su tope y no admitía gasto nuevo",
  RUBRO_SOBRE_TOPE: "el rubro quedó sobre su tope",
  RUBRO_DESCONGELADO: "el rubro recuperó el respaldo de sus asignaciones",
  ASIGNADO_SUPERA_TOPE: "lo asignado al rubro superaba su tope",
  SALDO_RUBRO_NO_COINCIDE:
    "el saldo del rubro no coincidía con la suma de sus compras",
  // Compras.
  ASIGNACION_A_RESERVA:
    "el rubro elegido era la reserva, que no admite asignaciones directas",
  ASIGNACION_NO_APARTADA:
    "no había una compra pendiente de aprobación con ese identificador",
  ASIGNACION_NO_VIGENTE: "no había una compra vigente con ese identificador",
  ASIGNACION_NO_CONTRATADA: "no había una compra contratada para esa operación",
  ASIGNACION_CON_PAGOS: "la compra ya tenía pagos",
  MONTO_NO_CUADRA:
    "la cantidad por el precio unitario no coincidía con el monto",
  SEGREGACION_DE_FUNCIONES:
    "la misma persona ya había intervenido en otra etapa de la compra",
  // Precio frente a la referencia.
  PRECIO_SOBRE_REFERENCIA:
    "el precio unitario superaba la referencia de precios",
  SOBRECOSTO:
    "el precio unitario superaba el umbral de sobrecosto sobre la mediana de referencia",
  PRECIO_SIN_COMPARAR: "no se pudo comparar el precio con la referencia",
  // Facturas.
  FACTURA_DUPLICADA:
    "ya existía una factura con el mismo emisor, número y tipo, o con el mismo CUFE",
  EMISOR_NO_COINCIDE:
    "el emisor de la factura no corresponde al proveedor contratado",
  CUFE_INVALIDO: "el CUFE de la factura no tenía un formato válido",
  FACTURADO_SUPERA_ASIGNADO:
    "el total facturado superaba el monto de la compra",
  FACTURA_NO_COINCIDE_DIAN:
    "el emisor o el monto de la factura no coincidía con la consulta a la DIAN",
  FACTURA_NO_ENCONTRADA_DIAN:
    "el CUFE de la factura no figuraba en la consulta a la DIAN",
  FACTURA_PARECIDA:
    "había otra factura por el mismo valor en fechas cercanas; conviene revisar si es la misma",
  DIFERENCIA_ENTRE_FUENTES:
    "las facturas de clases distintas reportadas en SECOP II superaban el valor del contrato",
  FACTURA_NO_EN_REVISION: "la factura no estaba pendiente de revisión",
  // Entregas y pagos.
  FACTURA_NO_LIBERADA:
    "no había una factura registrada y sin revisión pendiente que pagar",
  FACTURA_FUERA_DE_VIGENCIA:
    "la fecha de la factura quedaba fuera de la vigencia del contrato",
  PAGADO_SUPERA_FACTURADO:
    "lo pagado acumulado superaba lo facturado registrado en el contrato",
  PAGO_SIN_FACTURA:
    "había un pago registrado sin una factura positiva fechada en o antes de la fecha del pago en el mismo contrato",
  PAGO_DUPLICADO: "ya existía un pago registrado con esa misma clave",
  SIN_RECIBIDO: "faltaba el registro de la entrega",
  SIN_SALDO_PAGABLE: "no había saldo por pagar con las entregas registradas",
  PAGO_SUPERA_ASIGNADO: "el giro superaba el saldo pendiente de la compra",
  PAGO_SUPERA_CONTRATADO: "el giro superaba el saldo contratado del rubro",
  ENTREGA_PARCIAL: "la entrega registrada era menor que la esperada",
  CANTIDAD_ESPERADA_NO_COINCIDE:
    "la cantidad esperada no coincidía con la ya registrada para la compra",
  RECIBIDO_SUPERA_ESPERADO:
    "la suma de las entregas superaba la cantidad esperada",
  // Proveedores.
  PROVEEDOR_DUPLICADO: "ya había un proveedor inscrito con ese documento",
  PROVEEDOR_NO_EN_REVISION: "el proveedor no estaba pendiente de revisión",
  PROVEEDOR_ACTIVIDAD_AJENA:
    "la actividad registrada del proveedor no corresponde al rubro",
  PROVEEDOR_EN_REVISION: "el proveedor seguía en revisión",
  PROVEEDOR_SIN_PRECALIFICAR: "el proveedor no estaba precalificado",
  PROVEEDOR_NO_HABILITADO:
    "el proveedor no estaba habilitado para esta operación",
  PROVEEDOR_LISTA_RESTRICTIVA:
    "el proveedor figura en una lista restrictiva (control simulado)",
  PROVEEDOR_CON_ANTECEDENTES:
    "una fuente consultada reporta antecedentes o sanciones del proveedor",
  PROVEEDOR_SOBRE_MAXIMO: "la suma asignada al proveedor superaba su máximo",
  NIT_INVALIDO: "el NIT o su dígito de verificación era inválido",
  EMPRESA_RECIENTE:
    "la empresa del proveedor tenía menos de doce meses de constituida",
  SIN_EXPERIENCIA: "el proveedor no reportó contratos previos",
  SIN_BENEFICIARIOS_FINALES: "el proveedor no declaró beneficiarios finales",
  CAPACIDAD_FINANCIERA:
    "el monto superaba la última cifra financiera reportada del proveedor",
  VERIFICACION_NO_DISPONIBLE: "una verificación externa no pudo completarse",
  // Necesidades y agente.
  NECESIDAD_DUPLICADA:
    "ya se había reportado ese bien en el municipio con la misma unidad",
  MUNICIPIO_NO_CORRESPONDE:
    "el municipio indicado no se pudo validar contra DIVIPOLA",
  AGENTE_NOTA: "el agente dejó una nota para revisión humana",
  AGENTE_MENSAJE: "el agente registró la traza de un mensaje de canal externo",
  MENSAJE_NO_ENCONTRADO:
    "no había un mensaje previo recibido para esa transición",
  TRANSICION_NO_PERMITIDA:
    "la transición solicitada sobre el estado del mensaje no estaba permitida",
};

/** Lo que se publica en lugar de un código que no está en `CONDICIONES`. */
export const REGLA_NO_CATALOGADA = "Regla no catalogada";

/** Sobre qué actuó el evento, por su `action_id`. */
export const OBJETOS: Readonly<Record<string, string>> = {
  "actor.registrar": "el registro de un aportante",
  "agente.mensaje": "un mensaje del agente",
  "agente.nota": "una nota del agente",
  "asignacion.anular": "la anulación de una compra",
  "asignacion.aprobar": "la aprobación de una compra",
  "asignacion.crear": "una asignación",
  "factura.registrar": "una factura",
  "factura.resolver": "la resolución de una factura",
  "factura.secop": "una factura de SECOP sin CUFE",
  "necesidad.registrar": "el registro de una necesidad",
  "pago.girar": "un pago",
  "pago.secop": "un pago de SECOP",
  "presupuesto.comprometer": "un compromiso de presupuesto",
  "presupuesto.retirar": "un retiro de presupuesto",
  "proveedor.inscribir": "la inscripción de un proveedor",
  "proveedor.resolver": "la resolución sobre un proveedor",
  "proveedor.verificar": "la verificación de un proveedor",
  "recibido.registrar": "un registro de entrega",
  "rubro.crear": "la creación de un rubro",
  "topes.definir": "un reparto de topes",
  "topes.reasignar": "una reasignación de topes",
};

function mayuscula(texto: string) {
  return `${texto[0].toUpperCase()}${texto.slice(1)}`;
}

/** El resultado registrado: de la decisión del evento; sin evento, del nivel. */
function resultado(alerta: Pick<AlertaVista, "accion" | "decision" | "nivel">) {
  const objeto = (alerta.accion && OBJETOS[alerta.accion]) || "una operación";
  const decision =
    alerta.decision ??
    (alerta.nivel === "bloqueo"
      ? "bloqueado"
      : alerta.nivel === "revision"
        ? "revision"
        : "permitido");
  if (decision === "bloqueado") return `Se detuvo ${objeto}`;
  if (decision === "revision") return `${mayuscula(objeto)} quedó en revisión`;
  return alerta.nivel === "aviso"
    ? `${mayuscula(objeto)} se registró con un aviso`
    : `${mayuscula(objeto)} se registró con una alerta de revisión`;
}

/**
 * El código canónico de una regla conocida (sin espacios alrededor, en
 * mayúsculas), o null si el texto guardado no es ninguna.
 */
export function codigoConocido(codigo: string): string | null {
  const canonico = codigo.trim().toUpperCase();
  return Object.hasOwn(CONDICIONES, canonico) ? canonico : null;
}

/** El hecho de una alerta: el resultado registrado y la condición de su regla. */
export function hechoDe(
  alerta: Pick<AlertaVista, "accion" | "decision" | "nivel" | "codigo">,
): string {
  const codigo = codigoConocido(alerta.codigo);
  return codigo
    ? `${resultado(alerta)}: ${CONDICIONES[codigo]}.`
    : `${resultado(alerta)} por una regla.`;
}

/** La regla que se publica: el código canónico si es conocido; si no, una etiqueta. */
export function reglaDe(codigo: string): string {
  return codigoConocido(codigo) ?? REGLA_NO_CATALOGADA;
}

const NIVELES: Record<AlertaVista["nivel"], { nombre: string; punto: string }> =
  {
    bloqueo: { nombre: "Bloqueo", punto: "bg-bloqueo" },
    revision: { nombre: "Revisión", punto: "bg-revision" },
    aviso: { nombre: "Aviso", punto: "bg-aviso" },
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
  /** Tablero y resumen de la misma instantánea que la vista. */
  tablero: Tablero;
  resumen: PaginaPublica["resumen"];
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

/** El enlace a `/vista` con la selección dada; omite lo vacío. */
export function enlaceVista(seleccion: Seleccion, ancla = "vista"): string {
  const params = new URLSearchParams();
  for (const p of PARAMETROS) {
    const valor = seleccion[p];
    if (valor) params.set(p, valor);
  }
  const query = params.toString();
  return `/vista${query ? `?${query}` : ""}${ancla ? `#${ancla}` : ""}`;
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
    regla: reglaDe(alerta.codigo),
    hecho: hechoDe(alerta),
    fecha: formatearDia(alerta.fecha),
    compra: alerta.compraId ? referenciaCompra(alerta.compraId) : null,
    compraId: alerta.compraId,
    rubro: alerta.rubroClave ? (rubros.get(alerta.rubroClave) ?? null) : null,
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
  const pagina = await leerPaginaPublica(workspaceId, pedido);
  if (!pagina) return undefined;
  const { vista } = pagina;

  const nombresRubro = new Map(
    vista.opciones.rubros.map((r) => [r.clave, r.nombre]),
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
  const pedidaCompra = primero(parametros.compra)?.toLowerCase() ?? null;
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
  if (filtro.aportante || compra) {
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
    tablero: pagina.tablero,
    resumen: pagina.resumen,
    vista,
    seleccion: {
      aportante: filtro.aportante?.actorId ?? null,
      rubro: filtro.rubro?.clave ?? null,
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
