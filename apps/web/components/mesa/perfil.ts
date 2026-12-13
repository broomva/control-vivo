import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PERFIL } from "../../../../scripts/datos/rubros";

// reproducir.ts registra el identificador Git del archivo completo, no del JSON.
export async function perfilVerificado(huella: string) {
  const archivo = await readFile(
    join(process.cwd(), "../../scripts/datos/rubros.ts"),
  ).catch(() => null);
  if (!archivo) return [];
  const actual = createHash("sha1")
    .update(`blob ${archivo.byteLength}\0`)
    .update(archivo)
    .digest("hex");
  return actual === huella
    ? PERFIL.map(([, nombre, , , , bps]) => ({ nombre, bps }))
    : [];
}
