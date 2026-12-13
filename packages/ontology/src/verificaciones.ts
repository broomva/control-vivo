import type { Alerta } from "./acciones/contrato";
import { formatearCop } from "./precios";

// Parámetros de demostración que fijaría el coordinador, no valores medidos.
export const DIAS_INSCRIPCION_ORDINARIA = 7;
export const MAXIMO_ORDINARIO_COP = 500_000_000n;
export const MAXIMO_TARDIO_COP = 50_000_000n;

const DIA_MS = 86_400_000;
const PESOS_NIT = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

/** Módulo 11 de la DIAN, aplicado al número sin el dígito de verificación. */
export function digitoVerificacionNit(nit: string): number {
  if (!/^\d{1,15}$/.test(nit)) throw new Error("Número de NIT inválido");
  let suma = 0;
  for (let i = 0; i < nit.length; i++) {
    suma += Number(nit[nit.length - 1 - i]) * PESOS_NIT[i];
  }
  const resto = suma % 11;
  return resto < 2 ? resto : 11 - resto;
}

export function nitValido(nit: string): boolean {
  const partes = /^([1-9]\d{0,14})-(\d)$/.exec(nit);
  return !!partes && digitoVerificacionNit(partes[1]) === Number(partes[2]);
}

// Único NIT ficticio de la lista de demostración. El solicitante no decide el resultado.
export function enListaRestrictivaSimulada(nit: string): boolean {
  return nit === "999999999999999-2";
}

export const HALLAZGOS_PROVEEDOR = {
  NIT_INVALIDO: "El NIT o su dígito de verificación es inválido.",
  PROVEEDOR_LISTA_RESTRICTIVA:
    "El proveedor figura en la lista restrictiva (control SIMULADO).",
  EMPRESA_RECIENTE: "La empresa tiene menos de doce meses de constituida.",
  SIN_BENEFICIARIOS_FINALES: "El proveedor no declaró beneficiarios finales.",
  SIN_EXPERIENCIA: "El proveedor no reportó contratos previos.",
};

/** El indicador proviene de la verificación almacenada (migración 022). */
export function bloqueoPorListaRestrictiva(
  enLista: boolean | null,
): Alerta | null {
  return enLista
    ? {
        nivel: "bloqueo",
        codigo: "PROVEEDOR_LISTA_RESTRICTIVA",
        mensaje: HALLAZGOS_PROVEEDOR.PROVEEDOR_LISTA_RESTRICTIVA,
      }
    : null;
}

export function bloqueoPorEstadoProveedor(
  estado: string | null | undefined,
  enLista: boolean | null = false,
  requisito: "habilitado" | "precalificado" = "precalificado",
): Alerta | null {
  const lista = bloqueoPorListaRestrictiva(enLista);
  if (lista) return lista;
  if (requisito === "habilitado") {
    return estado && estado !== "rechazado"
      ? null
      : {
          nivel: "bloqueo",
          codigo: "PROVEEDOR_NO_HABILITADO",
          mensaje: "El proveedor no está habilitado en este espacio.",
        };
  }
  if (estado === "precalificado") return null;
  return {
    nivel: "bloqueo",
    codigo: "PROVEEDOR_SIN_PRECALIFICAR",
    mensaje:
      estado === "nuevo_en_revision"
        ? "Resuelva primero la revisión del proveedor. Solo se puede contratar o pagar a un proveedor precalificado."
        : "El proveedor no está habilitado. Solo se puede contratar o pagar a un proveedor precalificado.",
  };
}

export function empresaReciente(fechaConstitucion: string, hoy: string) {
  const limite = new Date(hoy);
  limite.setUTCFullYear(limite.getUTCFullYear() - 1);
  // El 29 de febrero, el límite del año anterior es el 28, no el 1 de marzo.
  if (limite.getUTCMonth() !== new Date(hoy).getUTCMonth())
    limite.setUTCDate(0);
  return Date.parse(fechaConstitucion) > limite.getTime();
}

interface DatosInscripcion {
  nit: string;
  fechaConstitucion: string;
  beneficiariosFinales: readonly string[];
  contratosPrevios: number;
  fechaCreacionWorkspace: string;
}

export function verificarProveedorSimulado(
  input: DatosInscripcion,
  hoy: string,
) {
  return {
    simulada: true,
    ...evaluarInscripcion(input, hoy, enListaRestrictivaSimulada(input.nit)),
  } as const;
}

/** Fechas civiles de Colombia en formato AAAA-MM-DD. La inscripción ocurre hoy. */
export function evaluarInscripcion(
  input: DatosInscripcion,
  hoy: string,
  enListaRestrictiva: boolean,
) {
  const hallazgos: (keyof typeof HALLAZGOS_PROVEEDOR)[] = [];
  if (!nitValido(input.nit)) hallazgos.push("NIT_INVALIDO");
  if (enListaRestrictiva) hallazgos.push("PROVEEDOR_LISTA_RESTRICTIVA");
  if (empresaReciente(input.fechaConstitucion, hoy))
    hallazgos.push("EMPRESA_RECIENTE");
  if (!input.beneficiariosFinales.length)
    hallazgos.push("SIN_BENEFICIARIOS_FINALES");
  if (!input.contratosPrevios) hallazgos.push("SIN_EXPERIENCIA");

  const tardio =
    Date.parse(hoy) - Date.parse(input.fechaCreacionWorkspace) >
    DIAS_INSCRIPCION_ORDINARIA * DIA_MS;
  return {
    enListaRestrictiva,
    hallazgos,
    estado:
      enListaRestrictiva || hallazgos.includes("NIT_INVALIDO")
        ? "rechazado"
        : hallazgos.length
          ? "nuevo_en_revision"
          : "precalificado",
    montoMaximoCop: tardio ? MAXIMO_TARDIO_COP : MAXIMO_ORDINARIO_COP,
  } as const;
}

export function cufeValido(cufe: string): boolean {
  return /^[0-9a-f]{96}$/i.test(cufe);
}

export function verificarFacturaDianSimulada(cufe: string) {
  const valida = cufeValido(cufe);
  return {
    simulada: true,
    valida,
    motivo: valida
      ? "El formato del CUFE es válido (DIAN simulada)."
      : "El CUFE debe tener 96 caracteres hexadecimales (DIAN simulada).",
  } as const;
}

// Afinidades orientativas por prefijo CIIU. La reserva no tiene actividad propia.
const CONSTRUCCION = ["41", "42", "43"];
const AFINIDADES = new Map<string, string[]>([
  ["AGUA", ["36", "37", "1104", "422"]],
  ["ALIMENTACION", ["01", "10", "11", "463", "4711", "472", "56"]],
  ["SALUD", ["21", "325", "4645", "4773", "86"]],
  ["AYUDA_NO_ALIMENTARIA", ["13", "14", "31", "464", "475"]],
  ["ALOJAMIENTO", ["41", "55", "68"]],
  ["ESCOMBROS", ["38", "39", ...CONSTRUCCION]],
  ["VIAS", [...CONSTRUCCION, "49", "50", "51"]],
  ["SERVICIOS", ["35", "36", "37", "38", "42", "61"]],
  ["EDUCACION", ["18", "4761", "58", "85"]],
  ["LOGISTICA", ["49", "50", "51", "52", "53"]],
]);

function evaluarActividad(ciiu: string, codigo: string) {
  const actividadCiiu = ciiu.trim();
  const rubroCodigo = codigo.trim().toUpperCase();
  const prefijos = AFINIDADES.get(rubroCodigo);
  const afin = prefijos?.some((prefijo) => actividadCiiu.startsWith(prefijo));
  return { actividadCiiu, rubroCodigo, afin };
}

export function actividadAfinARubro(
  ciiu: string,
  rubroCodigo: string,
): boolean | "no determinable" {
  return evaluarActividad(ciiu, rubroCodigo).afin ?? "no determinable";
}

// Secciones representadas en AFINIDADES según CIIU Rev. 4 A.C., estructura detallada.
// https://www.dane.gov.co/files/sen/nomenclatura/ciiu/CIIU_Rev_4_AC2022.pdf#page=90
const SECCIONES = [
  [1, 3],
  [10, 33],
  [35, 35],
  [36, 39],
  [41, 43],
  [45, 47],
  [49, 53],
  [55, 56],
  [58, 63],
  [68, 68],
  [85, 85],
  [86, 88],
] as const;

// Para publicar una señal sobre un rubro estimado exigimos evidencia positiva
// de otra familia. Una actividad desconocida o cercana queda sin determinar.
export function actividadDeOtraSeccion(ciiu: string, codigo: string): boolean {
  const { actividadCiiu, rubroCodigo } = evaluarActividad(ciiu, codigo);
  const prefijos = AFINIDADES.get(rubroCodigo);
  if (!prefijos || !/^\d{4}$/.test(actividadCiiu)) return false;
  const division = (s: string) => Number(s.slice(0, 2));
  const seccion = SECCIONES.find(
    ([desde, hasta]) =>
      division(actividadCiiu) >= desde && division(actividadCiiu) <= hasta,
  );
  if (
    !seccion ||
    prefijos.some((p) => division(p) >= seccion[0] && division(p) <= seccion[1])
  )
    return false;
  return [...AFINIDADES.keys()].some(
    (r) => actividadAfinARubro(actividadCiiu, r) === true,
  );
}

export function alertaActividadProveedor(
  actividadCiiu: string,
  rubroCodigo: string,
): Alerta | null {
  const { afin, ...datos } = evaluarActividad(actividadCiiu, rubroCodigo);
  if (afin !== false) return null;
  return {
    nivel: "revision",
    codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
    mensaje: "La actividad del proveedor no corresponde al rubro.",
    datos,
  };
}

// La clave de la migración 021 conserva un cero si todo el bloque numérico es cero.
export function normalizarNumeroFactura(numero: string): string {
  return numero
    .toUpperCase()
    .replace(/[\s\u2010-\u2015\u2212-]+/g, "")
    .replace(/(^|\D)0+(?=\d)/g, "$1");
}

export function normalizarTipoFactura(tipo: string): string {
  return tipo.trim().toLowerCase().replace(/\s+/g, " ");
}

interface FacturaComparable {
  nitEmisor: string;
  numero: string;
  montoCop: string;
  fecha: string;
}

export function facturaParecida(
  a: FacturaComparable,
  b: FacturaComparable,
): boolean {
  return (
    a.nitEmisor === b.nitEmisor &&
    normalizarNumeroFactura(a.numero) !== normalizarNumeroFactura(b.numero) &&
    BigInt(a.montoCop) === BigInt(b.montoCop) &&
    Math.abs(Date.parse(a.fecha) - Date.parse(b.fecha)) <= 7 * DIA_MS
  );
}

/**
 * Identidad determinística para facturas de SECOP II publicadas sin CUFE ni
 * número de factura. Nunca genera un CUFE sintético; queda marcada como `sin_cufe`.
 */
export function claveFacturaSinCufe(entrada: {
  contratoId: string;
  fecha: string | null;
  montoCop: string;
  secuencia: number;
}): string {
  const fecha = entrada.fecha ? entrada.fecha.slice(0, 10) : "sin-fecha";
  return `sin_cufe:${entrada.contratoId.trim()}:${fecha}:${entrada.montoCop.trim()}:${entrada.secuencia}`;
}

export function esFacturaSinCufe(clave: string): boolean {
  return clave.startsWith("sin_cufe:");
}

export function clavePagoSecop(entrada: {
  contratoId: string;
  fecha: string | null;
  montoCop: string;
  secuencia: number;
}): string {
  const fecha = entrada.fecha ? entrada.fecha.slice(0, 10) : "sin-fecha";
  return `pago_secop:${entrada.contratoId.trim()}:${fecha}:${entrada.montoCop.trim()}:${entrada.secuencia}`;
}

export interface EvaluacionFacturaSecop {
  claveSecop: string;
  contratoId: string;
  montoCop: bigint;
  facturadoClasesPrevioCop: bigint;
  valorContratoCop: bigint;
  claseNumero?: number | null;
  claseYaRegistrada?: boolean;
  facturadoOtrasClasesCop?: bigint | null;
  claseMaxPrevioCop?: bigint | null;
  facturadoClasesDistintasContratoCop?: bigint | null;
  fechaFactura: string | null;
  fechaInicioContrato: string;
  fechaFinContrato?: string | null;
  duplicadoMismaFechaMonto: boolean;
}

/**
 * Evalúa una factura histórica de SECOP II sin CUFE como observación para
 * revisión (nunca bloqueo operativo), con fuente y fecha verificables:
 * - DIFERENCIA_ENTRE_FUENTES: solo cuando las clases distintas de número de
 *   factura superan el valor del contrato (sin doble conteo de una misma clase).
 * - FACTURA_FUERA_DE_VIGENCIA: solo cuando la fecha asociada de forma única es
 *   anterior a la firma del contrato o posterior a su fin.
 * - FACTURA_PARECIDA: dos facturas del mismo contrato con igual monto positivo
 *   y misma fecha (posible duplicado para revisión, sin atribuir emisor).
 */
export function evaluarFacturaSecop(entrada: EvaluacionFacturaSecop): Alerta[] {
  const alertas: Alerta[] = [];
  const {
    claveSecop,
    contratoId,
    montoCop,
    facturadoClasesPrevioCop,
    valorContratoCop,
    claseNumero = null,
    claseYaRegistrada = false,
    facturadoOtrasClasesCop = null,
    claseMaxPrevioCop = null,
    facturadoClasesDistintasContratoCop = null,
    fechaFactura,
    fechaInicioContrato,
    fechaFinContrato = null,
    duplicadoMismaFechaMonto,
  } = entrada;
  const fechaTexto = fechaFactura
    ? ` del ${fechaFactura}`
    : " sin asociación única de fecha";
  const baseDatos = {
    origen: "secop_sin_cufe",
    sinCufe: true,
    claveSecop,
    contratoId,
    fechaFactura,
    montoCop: montoCop.toString(),
  };

  let acumuladoClases: bigint | null = null;
  if (facturadoClasesDistintasContratoCop !== null) {
    acumuladoClases = facturadoClasesDistintasContratoCop;
  } else if (montoCop > 0n && claseNumero !== null) {
    if (claseMaxPrevioCop !== null && facturadoOtrasClasesCop !== null) {
      const maxClase =
        montoCop > claseMaxPrevioCop ? montoCop : claseMaxPrevioCop;
      acumuladoClases = facturadoOtrasClasesCop + maxClase;
    } else if (claseYaRegistrada) {
      acumuladoClases =
        facturadoOtrasClasesCop !== null
          ? facturadoOtrasClasesCop + montoCop
          : montoCop;
    } else {
      acumuladoClases = facturadoClasesPrevioCop + montoCop;
    }
  }
  if (acumuladoClases !== null && acumuladoClases > valorContratoCop) {
    const diferencia = acumuladoClases - valorContratoCop;
    alertas.push({
      nivel: "revision",
      codigo: "DIFERENCIA_ENTRE_FUENTES",
      mensaje: `Diferencia entre fuentes en SECOP II sin CUFE (${claveSecop})${fechaTexto}: facturas de clases distintas suman ${formatearCop(acumuladoClases)} y superan el valor del contrato (${formatearCop(valorContratoCop)}) en ${formatearCop(diferencia)}; requiere revisión.`,
      datos: {
        ...baseDatos,
        ...(claseNumero !== null ? { claseNumero } : {}),
        facturadoCop: acumuladoClases.toString(),
        valorContratoCop: valorContratoCop.toString(),
        diferenciaCop: diferencia.toString(),
      },
    });
  }

  if (fechaFactura !== null) {
    if (fechaFactura < fechaInicioContrato) {
      alertas.push({
        nivel: "revision",
        codigo: "FACTURA_FUERA_DE_VIGENCIA",
        mensaje: `Observación en SECOP II sin CUFE (${claveSecop}): factura fechada el ${fechaFactura}, anterior a la firma del contrato (${fechaInicioContrato}); requiere revisión.`,
        datos: {
          ...baseDatos,
          fechaInicioContrato,
          motivoVigencia: "anterior_a_inicio",
        },
      });
    } else if (fechaFinContrato !== null && fechaFactura > fechaFinContrato) {
      alertas.push({
        nivel: "revision",
        codigo: "FACTURA_FUERA_DE_VIGENCIA",
        mensaje: `Observación en SECOP II sin CUFE (${claveSecop}): factura fechada el ${fechaFactura}, posterior al fin del contrato (${fechaFinContrato}); requiere revisión.`,
        datos: {
          ...baseDatos,
          fechaFinContrato,
          motivoVigencia: "posterior_a_fin",
        },
      });
    }
  }

  if (montoCop > 0n && fechaFactura !== null && duplicadoMismaFechaMonto) {
    alertas.push({
      nivel: "revision",
      codigo: "FACTURA_PARECIDA",
      mensaje: `Posible duplicado en SECOP II sin CUFE (${claveSecop}): existe otra factura en el mismo contrato por ${formatearCop(montoCop)} con fecha ${fechaFactura}; requiere revisión.`,
      datos: baseDatos,
    });
  }

  return alertas;
}

export interface EvaluacionPagoSecop {
  clavePago: string;
  contratoId: string;
  montoCop: bigint;
  estadoSecop: string;
  fechaReal: string | null;
  tieneFacturaPositiva: boolean;
  todasFacturasConFecha: boolean;
  fechaMinimaFacturaContrato: string | null;
  facturadoHastaFechaCop: bigint;
  tieneFacturaHastaFecha: boolean;
  facturadoTotalContratoCop: bigint;
  facturadoClasesDistintasContratoCop?: bigint | null;
  pagadoPrevioHastaFechaCop: bigint;
  pagadoPrevioTotalCop: bigint;
}

/**
 * Evalúa únicamente pagos efectivamente ejecutados en SECOP II (`Pagado` con
 * `fechaReal` registrada) frente a facturas fechadas en o antes de la fecha del
 * pago cuando la asociación fecha-monto es única, o frente a la fecha mínima de
 * factura y el cierre del corte cuando las fechas/montos del contrato son ambiguos.
 * Nunca evalúa filas planeadas como pagadas ni emite bloqueos operativos.
 */
export function evaluarPagoSecop(entrada: EvaluacionPagoSecop): Alerta[] {
  const {
    clavePago,
    contratoId,
    montoCop,
    estadoSecop,
    fechaReal,
    tieneFacturaPositiva,
    todasFacturasConFecha,
    fechaMinimaFacturaContrato,
    facturadoHastaFechaCop,
    tieneFacturaHastaFecha,
    facturadoTotalContratoCop,
    facturadoClasesDistintasContratoCop = null,
    pagadoPrevioHastaFechaCop,
    pagadoPrevioTotalCop,
  } = entrada;

  if (
    montoCop <= 0n ||
    estadoSecop.trim().toLowerCase() !== "pagado" ||
    fechaReal === null
  ) {
    return [];
  }

  const alertas: Alerta[] = [];
  const baseDatos = {
    origen: "secop_sin_cufe",
    sinCufe: true,
    clavePago,
    contratoId,
    fechaReal,
    estadoSecop,
    montoCop: montoCop.toString(),
  };

  const sinFacturaEnFecha = todasFacturasConFecha
    ? !tieneFacturaHastaFecha
    : !tieneFacturaPositiva ||
      (fechaMinimaFacturaContrato !== null &&
        fechaReal < fechaMinimaFacturaContrato);

  if (sinFacturaEnFecha) {
    const detalleFecha =
      fechaMinimaFacturaContrato !== null &&
      fechaReal < fechaMinimaFacturaContrato
        ? ` (primera factura fechada el ${fechaMinimaFacturaContrato})`
        : "";
    alertas.push({
      nivel: "revision",
      codigo: "PAGO_SIN_FACTURA",
      mensaje: `Observación en SECOP II (${clavePago}): pago ejecutado por ${formatearCop(montoCop)} el ${fechaReal} sin factura positiva fechada el ${fechaReal} o antes en el mismo contrato${detalleFecha}; requiere revisión.`,
      datos: {
        ...baseDatos,
        fechaMinimaFacturaContrato,
      },
    });
    return alertas;
  }

  if (todasFacturasConFecha) {
    const acumuladoHastaFecha = pagadoPrevioHastaFechaCop + montoCop;
    if (acumuladoHastaFecha > facturadoHastaFechaCop) {
      const diferencia = acumuladoHastaFecha - facturadoHastaFechaCop;
      alertas.push({
        nivel: "revision",
        codigo: "PAGADO_SUPERA_FACTURADO",
        mensaje: `Observación en SECOP II (${clavePago}) del ${fechaReal}: lo pagado acumulado hasta esa fecha (${formatearCop(acumuladoHastaFecha)}) supera lo facturado fechado hasta el ${fechaReal} (${formatearCop(facturadoHastaFechaCop)}) en ${formatearCop(diferencia)}; requiere revisión.`,
        datos: {
          ...baseDatos,
          corteEvaluacion: "por_fecha",
          pagadoCop: acumuladoHastaFecha.toString(),
          facturadoCop: facturadoHastaFechaCop.toString(),
          diferenciaCop: diferencia.toString(),
        },
      });
    }
    return alertas;
  }

  const facturadoCierre =
    facturadoClasesDistintasContratoCop !== null
      ? facturadoClasesDistintasContratoCop
      : facturadoTotalContratoCop;
  const acumuladoTotal = pagadoPrevioTotalCop + montoCop;
  if (acumuladoTotal > facturadoCierre) {
    const diferencia = acumuladoTotal - facturadoCierre;
    alertas.push({
      nivel: "revision",
      codigo: "PAGADO_SUPERA_FACTURADO",
      mensaje: `Observación al cierre del corte en SECOP II (${clavePago}) del ${fechaReal}: lo pagado acumulado (${formatearCop(acumuladoTotal)}) supera lo facturado por clases distintas en el contrato (${formatearCop(facturadoCierre)}) en ${formatearCop(diferencia)}; requiere revisión.`,
      datos: {
        ...baseDatos,
        corteEvaluacion: "cierre_del_corte",
        pagadoCop: acumuladoTotal.toString(),
        facturadoCop: facturadoCierre.toString(),
        diferenciaCop: diferencia.toString(),
      },
    });
  }

  return alertas;
}
