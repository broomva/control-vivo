import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { enlacePublico, proveedor, type Sismo } from "@/lib/atlas/sismo";

export const ROTULO_REGLAS =
  "Reglas de Control Vivo aplicadas a registros públicos reales";

const texto = z.string().trim().min(1);
const ejemplo = z.object({
  contrato: texto,
  entidad: texto,
  proveedor: texto,
  valor: z.string().regex(/^\d+$/),
  fecha: z.iso.date(),
  hecho: texto,
  hechoCorto: texto.optional(),
  conjunto: z.string().regex(/^[a-z0-9]{4}-[a-z0-9]{4}$/),
  fuente: z.object({ conjunto: texto, url: texto }),
  fuente_url: texto,
});

const conteo = z.int().nonnegative();
const regla = z
  .object({
    regla: z.enum([
      "EMPRESA_RECIENTE",
      "SOBRECOSTO",
      "FACTURA_DUPLICADA",
      "ENTREGA_PARCIAL",
      "CUPO_EXCEDIDO",
      "COBERTURA_FUENTES",
      "PROVEEDOR_ACTIVIDAD_AJENA",
    ]),
    nombre: texto,
    descripcion: texto,
    evaluados: conteo,
    marcados: conteo,
    revisados: conteo.optional(),
    motivo: texto.optional(),
    motivoCorto: texto.optional(),
    ejemplos: z.array(ejemplo).max(3),
  })
  .refine(
    (r) =>
      r.marcados <= r.evaluados &&
      r.ejemplos.length <= r.marcados &&
      (r.evaluados > 0 || Boolean(r.motivo)),
  );
const archivo = z.object({
  rotulo: z.literal(ROTULO_REGLAS),
  corteDatos: z.iso.date(),
  reglas: z.array(z.unknown()),
});
export type Resultado = z.infer<typeof regla>;

// Sin el informe, el recorrido sigue explicando las reglas. Los conteos se
// leen tal cual, sin interpretar la descripción ni inferir duplicados.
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
  const informe = archivo.safeParse(contenido);
  if (!informe.success || informe.data.corteDatos !== datos.meta.corteDatos)
    return [];
  const contratos = new Map(
    datos.contratos
      .filter((c) => c.plataforma !== "secop_i")
      .map((c) => [c.id, c]),
  );
  const resultados: Resultado[] = [];
  for (const fila of informe.data.reglas) {
    const validada = regla.safeParse(fila);
    if (!validada.success) continue;
    const r = validada.data;
    if (resultados.some((otra) => otra.regla === r.regla)) continue;
    // El nombre y el expediente se publican con el mismo criterio del Atlas.
    const ejemplos = r.ejemplos.flatMap((e) => {
      const c = contratos.get(e.contrato);
      if (
        !c ||
        c.valorCop !== e.valor ||
        c.firmadoEn !== e.fecha ||
        enlacePublico(c.url) !== e.fuente_url ||
        e.fuente.conjunto !== e.conjunto ||
        e.fuente.url !== `https://www.datos.gov.co/d/${e.conjunto}`
      )
        return [];
      return [{ ...e, entidad: c.entidad.nombre, proveedor: proveedor(c) }];
    });
    if (ejemplos.length === r.ejemplos.length)
      resultados.push({ ...r, ejemplos });
  }
  return resultados;
}
