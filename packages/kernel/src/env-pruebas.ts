/**
 * `bun test` no carga `.env.local`. Este preload lo lee desde la raíz del
 * repositorio para que las pruebas del kernel lleguen a PostgreSQL.
 *
 * También sube el tiempo límite por defecto: cada suite crea su esquema en
 * una base de datos real, y varias suites a la vez contra la base
 * compartida pasan de los 5 segundos que Bun da a un `beforeAll`.
 */
import { setDefaultTimeout } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

setDefaultTimeout(60_000);

const archivo = join(import.meta.dir, "..", "..", "..", ".env.local");
if (existsSync(archivo)) {
  for (const linea of readFileSync(archivo, "utf8").split("\n")) {
    const par = linea.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!par || process.env[par[1]] !== undefined) {
      continue;
    }
    process.env[par[1]] = par[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}
