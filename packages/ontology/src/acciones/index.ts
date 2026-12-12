import { ACCIONES_AGENTE } from "./agente";
import { ACCIONES_COMPRAS } from "./compras";
import type { DefinicionAccion } from "./contrato";
import { necesidadRegistrar } from "./necesidades";
import { ACCIONES_PRESUPUESTO } from "./presupuesto";
import { ACCIONES_SISTEMA } from "./sistema";

export * from "./agente";
export * from "./compras";
export * from "./contrato";
export * from "./necesidades";
export * from "./presupuesto";
export * from "./sistema";

/** Registro único de acciones. La interfaz y el ejecutor leen de aquí. */
export const ACCIONES: readonly DefinicionAccion[] = [
  ...ACCIONES_PRESUPUESTO,
  necesidadRegistrar,
  ...ACCIONES_COMPRAS,
  ...ACCIONES_SISTEMA,
  ...ACCIONES_AGENTE,
];

export function buscarAccion(id: string): DefinicionAccion | undefined {
  return ACCIONES.find((accion) => accion.id === id);
}
