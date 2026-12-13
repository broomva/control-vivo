import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { enlacePublico, type Sismo } from "@/lib/atlas/sismo";

const regla = z.object({
  codigo: z.string().regex(/^[A-Z_]+$/),
  evaluados: z.int().positive(),
  marcados: z.int().positive(),
  ejemplos: z
    .array(
      z.object({
        id: z.string().optional(),
        url: z.string().optional(),
        fuente: z.string().optional(),
      }),
    )
    .min(1)
    .max(3),
});

const archivo = z.object({
  corteDatos: z.iso.date(),
  reglas: z.array(z.unknown()),
});

export type Resultado = {
  codigo: string;
  evaluados: number;
  marcados: number;
  enlaces: string[];
};

// La evaluación es del corte completo. No se atribuye al contrato del grafo.
// Solo se enlazan contratos que el lector del Atlas publicó en el mismo corte.
export async function leerReglas(
  datos: Sismo | null,
  cargar = () =>
    readFile(
      join(process.cwd(), "public", "datos", "sismo", "reglas.json"),
      "utf8",
    ),
): Promise<Resultado[]> {
  if (!datos) return [];
  let contenido: unknown;
  try {
    contenido = JSON.parse(await cargar());
  } catch (error) {
    if (
      error instanceof SyntaxError ||
      (error as NodeJS.ErrnoException).code === "ENOENT"
    )
      return [];
    throw error;
  }
  const validado = archivo.safeParse(contenido);
  if (!validado.success || validado.data.corteDatos !== datos.meta.corteDatos)
    return [];
  const contratos = new Map(
    datos.contratos
      .filter((c) => c.plataforma !== "secop_i")
      .map((c) => [c.id, enlacePublico(c.url)]),
  );
  const publicos = new Set(contratos.values());
  const resultados: Resultado[] = [];
  for (const fila of validado.data.reglas) {
    const leida = regla.safeParse(fila);
    if (!leida.success) continue;
    const { codigo, evaluados, marcados, ejemplos } = leida.data;
    if (marcados > evaluados || ejemplos.length > marcados) continue;
    const enlaces = new Set<string>();
    for (const { id, url, fuente } of ejemplos) {
      const enlace =
        url || fuente
          ? enlacePublico(url || fuente || "")
          : id && contratos.get(id);
      if (
        enlace &&
        publicos.has(enlace) &&
        (!id || contratos.get(id) === enlace)
      )
        enlaces.add(enlace);
    }
    if (enlaces.size && !resultados.some((r) => r.codigo === codigo))
      resultados.push({ codigo, evaluados, marcados, enlaces: [...enlaces] });
  }
  return resultados;
}
