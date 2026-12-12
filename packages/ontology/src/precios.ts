/**
 * Precio de referencia: detecta una compra con sobrecosto antes de girar.
 *
 * Una banda resume los precios unitarios que el Estado pagó por un mismo ítem
 * y una misma unidad en compras públicas reales (Tienda Virtual del Estado
 * Colombiano, datos.gov.co): cuántas filas, p25, mediana y p75, y las fechas
 * que cubre. Las bandas se calculan en ClickHouse y se copian a PostgreSQL;
 * esta función solo compara, sin E/S y con aritmética entera.
 *
 *   sin banda o n < MIN_FILAS_REFERENCIA       → sin_referencia (nunca alarma)
 *   precio > mediana × MULTIPLO_SOBRECOSTO      → bloqueo SOBRECOSTO
 *   precio > p75 × (1 + TOLERANCIA_SOBRE_P75)   → revision PRECIO_SOBRE_REFERENCIA
 *   lo demás                                    → dentro
 */
import type { Alerta } from "./acciones/contrato";
import type { Cop } from "./dinero";

/**
 * Parámetros de política de la demostración. En operación los fija el
 * coordinador de la emergencia; aquí son valores razonables, no normativos.
 */
/** Menos filas que esto no es una referencia: el precio no se juzga. */
export const MIN_FILAS_REFERENCIA = 30;
/** Holgura sobre el p75 antes de pedir revisión, en puntos básicos (10 %). */
export const TOLERANCIA_SOBRE_P75_BPS = 1_000;
/** Veces la mediana a partir de las cuales se bloquea, en puntos básicos (2×). */
export const MULTIPLO_SOBRECOSTO_BPS = 20_000;

const BPS = 10_000n;

export interface BandaPrecio {
  itemClave: string;
  nombre: string;
  unidad: string;
  /** Filas de la fuente que quedaron en la banda tras descartar atípicos. */
  n: number;
  p25Cop: Cop;
  medianaCop: Cop;
  p75Cop: Cop;
  /** Identificador del conjunto en datos.gov.co, por ejemplo 3hdv-smhz. */
  fuenteDataset: string;
  fuenteNombre: string;
  /** Fechas ISO (AAAA-MM-DD) de la primera y la última compra de la banda. */
  desde: string;
  hasta: string;
}

export interface EntradaPrecio {
  precioUnitarioCop: Cop;
  banda: BandaPrecio | null | undefined;
}

/** Los números que explican la decisión. Los montos viajan como texto. */
export interface DatosPrecio {
  itemClave: string;
  unidad: string;
  precioUnitarioCop: string;
  medianaCop: string;
  p25Cop: string;
  p75Cop: string;
  /** Veces la mediana, en centésimas y truncado: 235 significa 2,35×. */
  vecesMedianaCentesimas: number;
  n: number;
  fuenteDataset: string;
  desde: string;
  hasta: string;
}

export type ResultadoPrecio =
  | {
      nivel: "sin_referencia";
      motivo: "SIN_BANDA" | "POCAS_FILAS";
      mensaje: string;
      datos: Partial<DatosPrecio> & { precioUnitarioCop: string };
    }
  | { nivel: "dentro"; mensaje: string; datos: DatosPrecio }
  | {
      nivel: "revision";
      codigo: "PRECIO_SOBRE_REFERENCIA";
      mensaje: string;
      datos: DatosPrecio;
    }
  | {
      nivel: "bloqueo";
      codigo: "SOBRECOSTO";
      mensaje: string;
      datos: DatosPrecio;
    };

/** 1234567n → "$1.234.567". */
export function formatearCop(monto: Cop): string {
  const signo = monto < 0n ? "-" : "";
  const digitos = (monto < 0n ? -monto : monto).toString();
  return `${signo}$${digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

function formatearVeces(centesimas: number): string {
  const entero = Math.trunc(centesimas / 100);
  const resto = (centesimas % 100).toString().padStart(2, "0");
  return `${entero},${resto}`;
}

/** Umbral de revisión: el mayor precio que todavía no pide revisión. */
export function umbralRevisionCop(banda: BandaPrecio): Cop {
  return (banda.p75Cop * (BPS + BigInt(TOLERANCIA_SOBRE_P75_BPS))) / BPS;
}

/** Umbral de bloqueo: el mayor precio que todavía no se bloquea. */
export function umbralSobrecostoCop(banda: BandaPrecio): Cop {
  return (banda.medianaCop * BigInt(MULTIPLO_SOBRECOSTO_BPS)) / BPS;
}

export function evaluarPrecio({
  precioUnitarioCop: precio,
  banda,
}: EntradaPrecio): ResultadoPrecio {
  if (precio < 0n) {
    throw new Error("El precio unitario no puede ser negativo");
  }
  const precioTexto = precio.toString();
  if (!banda || banda.medianaCop <= 0n) {
    return {
      nivel: "sin_referencia",
      motivo: "SIN_BANDA",
      mensaje:
        "No hay precio de referencia para este ítem y unidad; el precio no se compara.",
      datos: { precioUnitarioCop: precioTexto },
    };
  }
  if (banda.n < MIN_FILAS_REFERENCIA) {
    return {
      nivel: "sin_referencia",
      motivo: "POCAS_FILAS",
      mensaje: `La referencia de ${banda.nombre} tiene ${banda.n} compras y se exigen ${MIN_FILAS_REFERENCIA}; el precio no se compara.`,
      datos: {
        precioUnitarioCop: precioTexto,
        itemClave: banda.itemClave,
        unidad: banda.unidad,
        n: banda.n,
        fuenteDataset: banda.fuenteDataset,
      },
    };
  }

  const centesimas = Number((precio * 100n) / banda.medianaCop);
  const datos: DatosPrecio = {
    itemClave: banda.itemClave,
    unidad: banda.unidad,
    precioUnitarioCop: precioTexto,
    medianaCop: banda.medianaCop.toString(),
    p25Cop: banda.p25Cop.toString(),
    p75Cop: banda.p75Cop.toString(),
    vecesMedianaCentesimas: centesimas,
    n: banda.n,
    fuenteDataset: banda.fuenteDataset,
    desde: banda.desde,
    hasta: banda.hasta,
  };
  const fuente = `${banda.n} compras de la Tienda Virtual del Estado entre ${banda.desde} y ${banda.hasta}, datos.gov.co ${banda.fuenteDataset}`;
  const comparacion = `${formatearCop(precio)} por ${banda.unidad} de ${banda.nombre} es ${formatearVeces(centesimas)} veces la mediana de ${formatearCop(banda.medianaCop)} (p75 ${formatearCop(banda.p75Cop)}; ${fuente})`;

  if (precio > umbralSobrecostoCop(banda)) {
    return {
      nivel: "bloqueo",
      codigo: "SOBRECOSTO",
      mensaje: `Sobrecosto: ${comparacion}. Supera ${formatearVeces(MULTIPLO_SOBRECOSTO_BPS / 100)} veces la mediana.`,
      datos,
    };
  }
  if (precio > umbralRevisionCop(banda)) {
    return {
      nivel: "revision",
      codigo: "PRECIO_SOBRE_REFERENCIA",
      mensaje: `Precio sobre la referencia: ${comparacion}. Supera el p75 en más de ${TOLERANCIA_SOBRE_P75_BPS / 100} %.`,
      datos,
    };
  }
  return {
    nivel: "dentro",
    mensaje: `Precio dentro de la referencia: ${comparacion}.`,
    datos,
  };
}

/** Convierte el resultado en la alerta que devuelve un handler, si la hay. */
export function alertaDePrecio(resultado: ResultadoPrecio): Alerta | null {
  if (resultado.nivel === "bloqueo" || resultado.nivel === "revision") {
    return {
      nivel: resultado.nivel,
      codigo: resultado.codigo,
      mensaje: resultado.mensaje,
      datos: { ...resultado.datos },
    };
  }
  return null;
}
