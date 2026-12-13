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
 *     soporte validado y por el recibido. Lo facturado con soporte validado
 *     es el tramo pagado + recibido + facturado del flujo
 *     (`etapasDeAsignacion`); de eso cuenta la proporción recibida
 *     (recibida / esperada), la misma regla con la que `pago.girar` paga
 *     una entrega parcial, y nunca menos de lo ya pagado.
 *   - El resto se reparte por causa, en este orden: proveedor no validado
 *     (toda la compra), rubro congelado (toda la compra), y si no, por etapa:
 *     sin factura validada, en revisión, facturado sin recibido. Vinculado más
 *     las causas suman lo asignado, al peso.
 */
import { bloqueoPorEstadoProveedor } from "@control-vivo/ontology";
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
    proveedorNoValidadoCop: string;
    rubroCongeladoCop: string;
    sinFacturaCop: string;
    enRevisionCop: string;
    sinRecibidoCop: string;
  };
  /** Lo pagado de la selección y cuánto de eso tiene los cuatro vínculos. */
  pagado: { totalCop: string; vinculadoCop: string };
}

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

const maximo = (a: bigint, b: bigint) => (a > b ? a : b);

/**
 * De lo facturado con soporte validado, lo que cubre el recibido: la regla de
 * `pago.girar` (monto facturado × recibida / esperada), tope en lo facturado.
 */
export function cubiertoPorRecibido(
  compra: { esperada: string | null; recibida: string | null },
  facturadoCop: bigint,
): bigint {
  if (compra.esperada === null || compra.recibida === null) return 0n;
  const esperada = BigInt(compra.esperada);
  if (esperada <= 0n) return 0n;
  const cubierto = (facturadoCop * BigInt(compra.recibida)) / esperada;
  return cubierto < facturadoCop ? cubierto : facturadoCop;
}

export function metricaDelReto(
  compras: readonly AsignacionConEtapas[],
  rubrosCongelados: ReadonlySet<string>,
): MetricaReto {
  let asignado = 0n;
  let vinculado = 0n;
  let proveedor = 0n;
  let rubro = 0n;
  let sinFactura = 0n;
  let enRevision = 0n;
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
    const facturado = etapa("pagado") + etapa("recibido") + etapa("facturado");
    const conRecibido = maximo(
      etapa("pagado"),
      cubiertoPorRecibido(c, facturado),
    );
    vinculado += conRecibido;
    pagadoVinculado += etapa("pagado");
    sinFactura += etapa("asignado");
    enRevision += etapa("en-revision");
    sinRecibido += facturado - conRecibido;
    // Con el proveedor validado no hay tramo bloqueado por proveedor; si lo
    // hubiera, se cuenta como proveedor no validado para que todo cuadre.
    proveedor += etapa("bloqueado");
  }
  return {
    asignadoCop: asignado.toString(),
    vinculadoCop: vinculado.toString(),
    porcentajeBps:
      asignado > 0n ? Number((vinculado * 10_000n) / asignado) : null,
    faltante: {
      proveedorNoValidadoCop: proveedor.toString(),
      rubroCongeladoCop: rubro.toString(),
      sinFacturaCop: sinFactura.toString(),
      enRevisionCop: enRevision.toString(),
      sinRecibidoCop: sinRecibido.toString(),
    },
    pagado: {
      totalCop: pagado.toString(),
      vinculadoCop: pagadoVinculado.toString(),
    },
  };
}
