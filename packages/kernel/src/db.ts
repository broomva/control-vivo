import { Pool, type PoolClient } from "pg";

export type Tx = PoolClient;

let pool: Pool | undefined;

export function obtenerPool(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL no está definida");
    }
    pool = new Pool({ connectionString: url, max: 5 });
  }
  return pool;
}

export async function cerrarPool(): Promise<void> {
  const actual = pool;
  pool = undefined;
  await actual?.end();
}

/**
 * Esquema de PostgreSQL en uso. Las pruebas corren en un esquema desechable
 * (CONTROL_VIVO_SCHEMA); la aplicación usa `public`.
 */
export function esquema(): string {
  const nombre = process.env.CONTROL_VIVO_SCHEMA ?? "public";
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(nombre)) {
    throw new Error(`Nombre de esquema inválido: ${nombre}`);
  }
  return nombre;
}

export interface FinTransaccion<T> {
  confirmar: boolean;
  valor: T;
}

/**
 * Corre `trabajo` dentro de una transacción. El propio trabajo decide si se
 * confirma o se revierte, así `simulate` y `commit` comparten el mismo código.
 */
export async function conTransaccion<T>(
  trabajo: (tx: Tx) => Promise<FinTransaccion<T>>,
): Promise<T> {
  const cliente = await obtenerPool().connect();
  try {
    await cliente.query("BEGIN");
    await cliente.query(`SET LOCAL search_path TO "${esquema()}", public`);
    const fin = await trabajo(cliente);
    await cliente.query(fin.confirmar ? "COMMIT" : "ROLLBACK");
    return fin.valor;
  } catch (error) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

/** Lectura sin efectos, en el esquema vigente. */
export async function conLectura<T>(
  trabajo: (tx: Tx) => Promise<T>,
): Promise<T> {
  return conTransaccion(async (tx) => ({
    confirmar: false,
    valor: await trabajo(tx),
  }));
}

type PausaDeInstantanea = (consultasHechas: number) => Promise<void> | void;
let pausaEnPruebas: PausaDeInstantanea | undefined;

/**
 * Solo pruebas: se llama después de cada consulta de una lectura con
 * `conInstantanea`, para escribir desde otra conexión a mitad de la lectura.
 */
export function usarPausaDeInstantaneaEnPruebas(pausa?: PausaDeInstantanea) {
  pausaEnPruebas = pausa;
}

/**
 * Lectura de varias consultas que deben ver el mismo momento: todas corren en
 * una instantánea `repeatable read, read only`. Úsela en todo modelo de
 * lectura que arme una respuesta con más de una consulta.
 */
export async function conInstantanea<T>(
  trabajo: (tx: Tx) => Promise<T>,
): Promise<T> {
  return conLectura(async (tx) => {
    await tx.query(
      "set transaction isolation level repeatable read, read only",
    );
    const pausa = pausaEnPruebas;
    if (!pausa) return trabajo(tx);
    let consultas = 0;
    const consultar = tx.query.bind(tx) as (
      ...a: unknown[]
    ) => Promise<unknown>;
    const espiada = new Proxy(tx, {
      get(objetivo, clave, receptor) {
        if (clave !== "query") return Reflect.get(objetivo, clave, receptor);
        return async (...argumentos: unknown[]) => {
          const resultado = await consultar(...argumentos);
          consultas += 1;
          await pausa(consultas);
          return resultado;
        };
      },
    });
    return trabajo(espiada);
  });
}
