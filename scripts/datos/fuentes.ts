import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { consultarPorLista } from "./socrata";
import { type ContratoInstantanea, pesosDesdeDecimal } from "./transformar";

const dir = join(import.meta.dir, "../../apps/web/public/datos/sismo");

export async function corte() {
  const contratos: (ContratoInstantanea & { plataforma?: string })[] =
    await Bun.file(join(dir, "contratos.json")).json();
  const { corteDatos } = await Bun.file(join(dir, "meta.json")).json();
  const secop = contratos.filter(
    (c) =>
      /^CO1\.PCCNTR\.\d+$/.test(c.id) &&
      (!c.plataforma || c.plataforma === "secop_ii"),
  );
  if (!secop.length || new Set(secop.map((c) => c.id)).size !== secop.length)
    throw new Error("Corte SECOP II vacío o con duplicados.");
  return { contratos: secop, corteDatos, ids: secop.map((c) => c.id) };
}

export function fuente(corteDatos: string, datos: Record<string, string>) {
  return {
    corteDatos,
    extraidoEn: new Date().toISOString(),
    plataforma: "SECOP II",
    conjuntos: Object.entries(datos).map(([id, nombre]) => ({
      id,
      nombre,
      url: `https://www.datos.gov.co/d/${id}`,
    })),
  };
}

export function filas<T>(
  id: string,
  clave: string,
  valores: string[],
  campos: readonly string[],
) {
  return consultarPorLista<T>(id, clave, valores, [clave, ...campos], clave, {
    tamanoLote: 100,
  });
}

export function dinero(s?: string) {
  if (!s?.trim()) return null;
  return pesosDesdeDecimal(s).toString();
}

export async function publicar(nombre: string, datos: unknown) {
  const destino = join(dir, `${nombre}.json`);
  const json = execFileSync(
    join(import.meta.dir, "../../node_modules/.bin/biome"),
    ["format", "--stdin-file-path", destino],
    { input: JSON.stringify(datos), maxBuffer: 8 * 1024 * 1024 },
  );
  await Bun.write(destino, json);
}
