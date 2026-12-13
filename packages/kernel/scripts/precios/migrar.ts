/**
 * bun run db:precios:migrar
 *
 * Aplica solo las migraciones 040 a 049 al esquema vigente
 * (CONTROL_VIVO_SCHEMA, o `public`). Ver `migraciones.ts`.
 */
import { migrarPrecios } from "./migraciones";

for (const hecha of await migrarPrecios()) {
  console.log(
    `Esquema "${hecha.esquema}": ${hecha.archivo} ${hecha.nueva ? "aplicada" : "ya estaba anotada; reaplicada sin cambios"}.`,
  );
}
