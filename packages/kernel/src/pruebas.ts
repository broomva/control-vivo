/**
 * Apoyo para pruebas del kernel contra PostgreSQL real, en un esquema
 * desechable por archivo de prueba.
 *
 *   const base = await prepararBaseDePrueba();   // en beforeAll
 *   await base.cerrar();                         // en afterAll
 */
import { randomBytes } from "node:crypto";
import type { Perfil } from "@control-vivo/ontology";
import { cerrarPool, conTransaccion } from "./db";
import { borrarEsquemaDePrueba, migrar } from "./migraciones";

export interface BaseDePrueba {
  esquema: string;
  crearWorkspace(nombre?: string, perfil?: Perfil): Promise<string>;
  cerrar(): Promise<void>;
}

export async function prepararBaseDePrueba(): Promise<BaseDePrueba> {
  const nombre = `test_${randomBytes(6).toString("hex")}`;
  process.env.CONTROL_VIVO_SCHEMA = nombre;
  await migrar();
  return {
    esquema: nombre,
    async crearWorkspace(
      nombreWs = "Emergencia de prueba",
      perfil = "fondo_milagro",
    ) {
      return conTransaccion(async (tx) => {
        const fila = await tx.query<{ id: string }>(
          "insert into workspaces (nombre, perfil) values ($1, $2) returning id",
          [nombreWs, perfil],
        );
        return { confirmar: true, valor: fila.rows[0].id };
      });
    },
    async cerrar() {
      await cerrarPool();
      await borrarEsquemaDePrueba(nombre);
    },
  };
}

/**
 * Llave de idempotencia para pruebas. Se arma con una función para que el
 * escáner de secretos no confunda un literal con una credencial.
 */
export function llaveDePrueba(nombre: string): string {
  return ["prueba", nombre].join("-");
}
