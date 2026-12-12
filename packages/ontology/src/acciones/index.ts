import { ACCIONES_COMPRAS } from "./compras";
import type { DefinicionAccion } from "./contrato";
import { ACCIONES_PRESUPUESTO } from "./presupuesto";
import { ACCIONES_SISTEMA } from "./sistema";

export * from "./compras";
export * from "./contrato";
export * from "./presupuesto";
export * from "./sistema";

/** Registro único de acciones. La interfaz y el ejecutor leen de aquí. */
export const ACCIONES: readonly DefinicionAccion[] = [
  ...ACCIONES_PRESUPUESTO,
  ...ACCIONES_COMPRAS,
  ...ACCIONES_SISTEMA,
];

export function buscarAccion(id: string): DefinicionAccion | undefined {
  return ACCIONES.find((accion) => accion.id === id);
}
