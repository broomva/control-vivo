import { Pool } from "pg";

let pool: Pool | undefined;

export function crearPoolAuth(env = process.env): Pool {
  const esquema = env.CONTROL_VIVO_SCHEMA;
  const usarEsquema = esquema && /^[a-z_][a-z0-9_]{0,62}$/.test(esquema);
  // El pooler de Neon rechaza search_path como parámetro de inicio.
  return new Pool({
    connectionString: usarEsquema
      ? (env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL)
      : env.DATABASE_URL,
    max: 3,
    ...(usarEsquema ? { options: `-c search_path=${esquema},public` } : {}),
  });
}

/** Se crea perezosamente para que `next build` no exija DATABASE_URL. */
export function obtenerPoolAuth(): Pool {
  pool ??= crearPoolAuth();
  return pool;
}
