import { estadoCupo, type Tablero } from "@control-vivo/ontology";
import { sumarCop } from "@/lib/formato";
import type { Detalle } from "./datos";

export function flujo(tablero: Tablero, detalle?: Detalle, retiro?: string) {
  const actores = detalle?.actores
    .map((a) => ({
      ...a,
      monto: sumarCop(
        ...detalle.compromisos
          .filter((c) => c.actorId === a.actorId)
          .map((c) => c.montoCop),
      ),
    }))
    .filter((a) => a.monto !== "0");
  const descuento = actores?.find((a) => a.actorId === retiro)?.monto ?? "0";
  const base = BigInt(tablero.totalComprometidoCop) - BigInt(descuento);
  const total = base > 0n ? base : 0n;
  const rubros = tablero.rubros.map((r) => {
    const cupo = estadoCupo(total, {
      topeBps: r.topeBps,
      apartadaCop: BigInt(r.apartadaCop),
      contratadaCop: BigInt(r.contratadaCop),
      pagadaCop: BigInt(r.pagadaCop),
    });
    return {
      ...r,
      usado: String(cupo.usadoCop),
      tope: String(cupo.topeCop),
      libre: String(cupo.disponibleCop),
      exceso: String(cupo.sinRespaldoCop),
      congelado: cupo.congelado,
    };
  });
  const proveedores = detalle?.proveedores
    .map((p) => {
      const compras = detalle.asignaciones.filter(
        (a) => a.proveedorId === p.proveedorId,
      );
      return {
        ...p,
        monto: sumarCop(...compras.map((a) => a.montoCop)),
        pagado: sumarCop(...compras.map((a) => a.pagadoCop)),
        compras,
      };
    })
    .filter((p) => p.compras.length)
    .sort(
      (a, b) =>
        rubros.findIndex((r) => r.rubroId === a.compras[0].rubroId) -
        rubros.findIndex((r) => r.rubroId === b.compras[0].rubroId),
    );
  return {
    actores,
    rubros,
    proveedores,
    total: String(total),
    asignado: sumarCop(...rubros.map((r) => r.usado)),
    pagado: sumarCop(...rubros.map((r) => r.pagadaCop)),
  };
}
