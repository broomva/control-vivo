/**
 * Métrica de éxito del reto, con su redacción: «Porcentaje del gasto asociado
 * a un proveedor validado, un rubro aprobado, una factura y un recibido».
 * Mide los registros de esta plataforma, no el gasto público real.
 *
 * Definición:
 *   - Denominador: lo asignado (apartado o contratado, no anulado) en las
 *     compras de la selección: el gasto registrado en la plataforma.
 *   - Numerador: de cada compra, los pesos que están a la vez con un
 *     proveedor precalificado (`bloqueoPorEstadoProveedor(...) === null`,
 *     el mismo predicado que habilita contratar y girar), en un rubro que no
 *     está congelado al leer (`estadoCupo`), cubiertos por una factura con
 *     soporte validado y por el recibido. De cada factura validada cuenta lo
 *     que la entrega permite pagar (`pagableDeFactura`, la misma función del
 *     giro, factura por factura), nunca más que la factura y nunca menos de
 *     lo ya pagado.
 *   - Cada peso fuera del numerador lleva la causa que dice su registro:
 *     proveedor no validado (toda la compra), rubro congelado (toda la
 *     compra), compra retenida en revisión antes de facturar, factura
 *     retenida en revisión, sin factura, o facturado sin recibido. Vinculado
 *     más las causas suman lo asignado, al peso.
 */
import {
  bloqueoPorEstadoProveedor,
  pagableDeFactura,
} from "@control-vivo/ontology";
import type { AsignacionConEtapas } from "./flujo";

export interface MetricaReto {
  /** Lo asignado en la selección (denominador). */
  asignadoCop: string;
  /** Lo que tiene los cuatro vínculos (numerador). */
  vinculadoCop: string;
  /** Vinculado sobre asignado, en puntos básicos, hacia abajo; null sin gasto. */
  porcentajeBps: number | null;
  /** Lo que falta, por causa. Vinculado + causas = asignado. */
  faltante: {
    /** El proveedor no está precalificado o figura en lista restrictiva. */
    proveedorNoValidadoCop: string;
    /** El rubro quedó sobre su tope al leer. */
    rubroCongeladoCop: string;
    /** Apartada y retenida por un control, sin factura todavía. */
    compraEnRevisionCop: string;
    /** Cubierto por una factura retenida en revisión. */
    facturaEnRevisionCop: string;
    /** Sin factura que lo cubra. */
    sinFacturaCop: string;
    /** Facturado con soporte validado, sin recibido que lo cubra. */
    sinRecibidoCop: string;
  };
  /** Lo pagado de la selección y cuánto de eso tiene los cuatro vínculos. */
  pagado: { totalCop: string; vinculadoCop: string };
}

/** Una compra de la selección con los montos de sus facturas validadas. */
export type CompraDeMetrica = AsignacionConEtapas & {
  facturasValidadasCop: readonly bigint[];
};

/** Si el proveedor de la compra está validado (precalificado y fuera de lista). */
export function proveedorValidado(compra: {
  estado_proveedor: string | null;
  en_lista_restrictiva: boolean | null;
}): boolean {
  return (
    bloqueoPorEstadoProveedor(
      compra.estado_proveedor,
      compra.en_lista_restrictiva,
    ) === null
  );
}

const minimo = (a: bigint, b: bigint) => (a < b ? a : b);
const maximo = (a: bigint, b: bigint) => (a > b ? a : b);

/**
 * De las facturas validadas de una compra, lo que cubre el recibido: la regla
 * del giro (`pagableDeFactura`) aplicada a cada factura, con tope en ella.
 */
export function cubiertoPorRecibido(
  compra: { esperada: string | null; recibida: string | null },
  facturasValidadasCop: readonly bigint[],
): bigint {
  if (compra.esperada === null || compra.recibida === null) return 0n;
  const esperada = BigInt(compra.esperada);
  if (esperada <= 0n) return 0n;
  const recibida = BigInt(compra.recibida);
  return facturasValidadasCop.reduce(
    (suma, monto) =>
      suma + minimo(monto, pagableDeFactura(monto, recibida, esperada)),
    0n,
  );
}

export function metricaDelReto(
  compras: readonly CompraDeMetrica[],
  rubrosCongelados: ReadonlySet<string>,
): MetricaReto {
  let asignado = 0n;
  let vinculado = 0n;
  let proveedor = 0n;
  let rubro = 0n;
  let compraEnRevision = 0n;
  let facturaEnRevision = 0n;
  let sinFactura = 0n;
  let sinRecibido = 0n;
  let pagado = 0n;
  let pagadoVinculado = 0n;
  for (const c of compras) {
    const monto = BigInt(c.monto_cop);
    const etapa = (e: Parameters<typeof c.etapas.get>[0]) =>
      c.etapas.get(e) ?? 0n;
    asignado += monto;
    pagado += etapa("pagado");
    if (!proveedorValidado(c)) {
      proveedor += monto;
      continue;
    }
    if (rubrosCongelados.has(c.rubro_id)) {
      rubro += monto;
      continue;
    }
    // Con el proveedor precalificado el flujo no bloquea por proveedor: si
    // aparece un tramo bloqueado, la lectura está mal y se dice.
    if (etapa("bloqueado") !== 0n) {
      throw new Error(
        `La compra ${c.id} tiene un tramo bloqueado con el proveedor validado.`,
      );
    }
    const facturado = etapa("pagado") + etapa("recibido") + etapa("facturado");
    const conRecibido = minimo(
      facturado,
      maximo(etapa("pagado"), cubiertoPorRecibido(c, c.facturasValidadasCop)),
    );
    vinculado += conRecibido;
    pagadoVinculado += etapa("pagado");
    sinRecibido += facturado - conRecibido;
    sinFactura += etapa("asignado");
    // La etapa «en revisión» del flujo junta dos registros distintos: lo
    // cubierto por facturas retenidas y una compra apartada retenida antes
    // de facturar. Se separan con el monto de las facturas retenidas.
    const retenido = etapa("en-revision");
    const porFactura = minimo(retenido, BigInt(c.factura_en_revision_cop));
    facturaEnRevision += porFactura;
    compraEnRevision += retenido - porFactura;
  }
  return {
    asignadoCop: asignado.toString(),
    vinculadoCop: vinculado.toString(),
    porcentajeBps:
      asignado > 0n ? Number((vinculado * 10_000n) / asignado) : null,
    faltante: {
      proveedorNoValidadoCop: proveedor.toString(),
      rubroCongeladoCop: rubro.toString(),
      compraEnRevisionCop: compraEnRevision.toString(),
      facturaEnRevisionCop: facturaEnRevision.toString(),
      sinFacturaCop: sinFactura.toString(),
      sinRecibidoCop: sinRecibido.toString(),
    },
    pagado: {
      totalCop: pagado.toString(),
      vinculadoCop: pagadoVinculado.toString(),
    },
  };
}
