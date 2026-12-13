import { esquema } from "../src/db";
import { entornoDeMigracion, migrar } from "../src/migraciones";

// Con `--directa`, quien migra la base alojada pide la conexión sin pooler.
// El entorno se pasa como valor: asignar a process.env convierte una variable
// ausente en el texto "undefined".
const nuevas = await migrar(entornoDeMigracion(process.argv.slice(2)));
console.log(
  nuevas.length === 0
    ? `Esquema "${esquema()}": sin migraciones pendientes.`
    : `Esquema "${esquema()}": aplicadas ${nuevas.join(", ")}.`,
);
