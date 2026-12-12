import { esquema } from "../src/db";
import { migrar } from "../src/migraciones";

const nuevas = await migrar();
console.log(
  nuevas.length === 0
    ? `Esquema "${esquema()}": sin migraciones pendientes.`
    : `Esquema "${esquema()}": aplicadas ${nuevas.join(", ")}.`,
);
