import { Pool } from "pg";

let pool: Pool | undefined;

/**
 * Pool del acceso. Mismo driver y misma base que el kernel. Usa el esquema de
 * CONTROL_VIVO_SCHEMA cuando está definido (las pruebas corren en uno
 * desechable) y `public` en la aplicación. Se crea perezosamente para que
 * `next build` no exija DATABASE_URL.
 */
export function obtenerPoolAuth(): Pool {
  if (!pool) {
    const esquema = process.env.CONTROL_VIVO_SCHEMA;
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 3,
      ...(esquema && /^[a-z_][a-z0-9_]{0,62}$/.test(esquema)
        ? { options: `-c search_path=${esquema},public` }
        : {}),
    });
  }
  return pool;
}
