import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  esProveedorJuridicoVerificado,
  normalizarNitPublico,
  type ProveedorVerificable,
} from "@control-vivo/ontology";

export const PREFIJO_ID_OPACO = "persona";

function compararTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Asigna identificadores opacos deterministas (`persona-1`, `persona-2`, ...)
 * a proveedores no verificados como persona jurídica, ordenados por su primer
 * ID de contrato ascendente. Conserva la agrupación entre contratos del mismo
 * proveedor sin exponer códigos de proveedor ni documentos.
 */
export function asignarIdsOpacosProveedores(
  entradas: ReadonlyArray<{ contratoId: string; clave: string }>,
): Map<string, string> {
  const primerContratoPorClave = new Map<string, string>();
  for (const { contratoId, clave } of entradas) {
    const actual = primerContratoPorClave.get(clave);
    if (actual === undefined || compararTexto(contratoId, actual) < 0) {
      primerContratoPorClave.set(clave, contratoId);
    }
  }
  const clavesOrdenadas = [...primerContratoPorClave.entries()]
    .sort(
      ([claveA, contratoA], [claveB, contratoB]) =>
        compararTexto(contratoA, contratoB) || compararTexto(claveA, claveB),
    )
    .map(([clave]) => clave);

  const mapa = new Map<string, string>();
  for (let i = 0; i < clavesOrdenadas.length; i++) {
    mapa.set(clavesOrdenadas[i], `${PREFIJO_ID_OPACO}-${i + 1}`);
  }
  return mapa;
}

export interface ContratoConProveedor {
  id: string;
  proveedor: ProveedorVerificable & {
    [clave: string]: unknown;
  };
  [clave: string]: unknown;
}

/**
 * Reemplaza en un corte de contratos todo `proveedor.id` que no corresponda a
 * una persona jurídica verificada según `esProveedorJuridicoVerificado` (el
 * mismo predicado usado por la exportación OCDS) por un ordinal opaco
 * `persona-<n>` ordenado por primer contrato.
 */
export function sanearContratos<T extends ContratoConProveedor>(
  contratos: readonly T[],
  nitsVerificados?: ReadonlySet<string>,
): { contratos: T[]; reemplazados: number; proveedoresUnicos: number } {
  const entradas: Array<{ contratoId: string; clave: string }> = [];
  for (const c of contratos) {
    if (!esProveedorJuridicoVerificado(c.proveedor, nitsVerificados)) {
      entradas.push({ contratoId: c.id, clave: c.proveedor.id });
    }
  }
  const mapa = asignarIdsOpacosProveedores(entradas);
  let reemplazados = 0;
  const saneados = contratos.map((c) => {
    if (esProveedorJuridicoVerificado(c.proveedor, nitsVerificados)) return c;
    const nuevoId = mapa.get(c.proveedor.id);
    if (!nuevoId) return c;
    reemplazados += 1;
    return {
      ...c,
      proveedor: {
        ...c.proveedor,
        id: nuevoId,
      },
    };
  });
  return {
    contratos: saneados,
    reemplazados,
    proveedoresUnicos: mapa.size,
  };
}

async function ejecutar(directorio: string) {
  const rutaContratos = join(directorio, "contratos.json");
  const rutaProveedores = join(directorio, "proveedores.json");
  const rutaPublicacion = join(directorio, "publicacion.json");
  const originales = JSON.parse(
    await readFile(rutaContratos, "utf8"),
  ) as ContratoConProveedor[];
  const listaProveedores = JSON.parse(
    await readFile(rutaProveedores, "utf8"),
  ) as Array<{ nit?: string }>;
  const nitsVerificados = new Set<string>();
  for (const p of listaProveedores) {
    const nit = normalizarNitPublico(p.nit);
    if (nit) nitsVerificados.add(nit);
  }
  const { contratos, reemplazados, proveedoresUnicos } = sanearContratos(
    originales,
    nitsVerificados,
  );
  let cambiados = 0;
  for (let i = 0; i < originales.length; i++) {
    if (originales[i].proveedor.id !== contratos[i].proveedor.id) {
      cambiados += 1;
    }
  }
  const textoContratos = `${JSON.stringify(contratos, null, 2)}\n`;
  await writeFile(rutaContratos, textoContratos, "utf8");

  const huella = createHash("sha256").update(textoContratos).digest("hex");
  const publicacion = JSON.parse(await readFile(rutaPublicacion, "utf8")) as {
    algoritmo: string;
    archivos: Record<string, string>;
  };
  publicacion.archivos["contratos.json"] = huella;
  await writeFile(
    rutaPublicacion,
    `${JSON.stringify(publicacion, null, 2)}\n`,
    "utf8",
  );
  console.log(
    JSON.stringify({
      contratosTotal: contratos.length,
      reemplazados,
      cambiados,
      proveedoresUnicos,
    }),
  );
}

if (import.meta.main) {
  const directorio =
    process.argv[2] ??
    join(import.meta.dir, "../../apps/web/public/datos/sismo");
  await ejecutar(directorio);
}
