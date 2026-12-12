import type { Alerta } from "@control-vivo/ontology";

export function alertaCapacidadFinanciera(
  monto: bigint,
  ingresos: string | null,
  activos: string | null,
): Alerta | null {
  const comparaciones: string[] = [];
  for (const [nombre, valor] of [
    ["ingresos ordinarios", ingresos],
    ["activos totales", activos],
  ] as const) {
    if (valor == null || monto <= BigInt(valor)) continue;
    const relacion =
      BigInt(valor) === 0n
        ? "base cero"
        : `${((monto * 100n) / BigInt(valor)).toString()} %`;
    comparaciones.push(`${nombre}: ${monto}/${valor} COP (${relacion})`);
  }
  if (!comparaciones.length) return null;
  return {
    nivel: "revision",
    codigo: "CAPACIDAD_FINANCIERA",
    mensaje: `La asignación supera la última cifra reportada en RUES. ${comparaciones.join(", ")}.`,
    datos: {
      montoCop: monto.toString(),
      ingresosCop: ingresos,
      activosCop: activos,
    },
  };
}
