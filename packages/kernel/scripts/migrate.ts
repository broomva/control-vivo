import { esquema } from "../src/db";
import { entornoDeMigracion, migrar } from "../src/migraciones";

// Con `--directa`, quien migra la base alojada pide la conexión sin pooler.
process.env.DATABASE_URL = entornoDeMigracion(
  process.argv.slice(2),
).DATABASE_URL;

const nuevas = await migrar();
console.log(
  nuevas.length === 0
    ? `Esquema "${esquema()}": sin migraciones pendientes.`
    : `Esquema "${esquema()}": aplicadas ${nuevas.join(", ")}.`,
);
