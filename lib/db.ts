import { Pool } from "pg";

let pool: Pool | undefined;

/**
 * Pool del acceso. Mismo driver y misma base que el kernel, esquema `public`.
 * Se crea perezosamente para que `next build` no exija DATABASE_URL.
 */
export function obtenerPoolAuth(): Pool {
  if (!pool) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  }
  return pool;
}
