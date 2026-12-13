/**
 * Qué acciones ve cada rol, agrupadas por pieza del reto. Todo sale del
 * registro `ACCIONES` de la ontología: ninguna lista de ids escrita a mano.
 */
import {
  type DefinicionAccion,
  PIEZAS,
  type Pieza,
  type Rol,
} from "@control-vivo/ontology";
import { z } from "zod";
import { type Campo, camposDesdeEsquema } from "./formulario";

export function accionesParaRol(
  acciones: readonly DefinicionAccion[],
  rol: Rol,
): DefinicionAccion[] {
  return acciones.filter((accion) => accion.roles.includes(rol));
}

export interface GrupoPieza<T> {
  pieza: Pieza;
  titulo: string;
  acciones: T[];
}

export function agruparPorPieza<T extends { pieza: Pieza }>(
  acciones: readonly T[],
): GrupoPieza<T>[] {
  return (Object.keys(PIEZAS).map(Number) as Pieza[])
    .map((pieza) => ({
      pieza,
      titulo: PIEZAS[pieza],
      acciones: acciones.filter((accion) => accion.pieza === pieza),
    }))
    .filter((grupo) => grupo.acciones.length > 0);
}

/** Lo que el cliente necesita para dibujar una acción. Serializable. */
export interface AccionVista {
  id: string;
  titulo: string;
  descripcion: string;
  pieza: Pieza;
  campos: Campo[];
}

export function vistaDeAccion(accion: DefinicionAccion): AccionVista {
  let esquema: unknown;
  try {
    esquema = z.toJSONSchema(accion.entrada, {
      io: "input",
      unrepresentable: "any",
    });
  } catch {
    esquema = {};
  }
  return {
    id: accion.id,
    titulo: accion.titulo,
    descripcion: accion.descripcion,
    pieza: accion.pieza,
    campos: camposDesdeEsquema(esquema),
  };
}
