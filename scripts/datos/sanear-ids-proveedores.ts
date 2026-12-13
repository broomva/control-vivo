import { createHash, randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  ETIQUETA_NOMBRE_RESERVADO,
  ETIQUETA_PERSONA_NATURAL,
  esProveedorJuridicoVerificado,
  nombrePublicable,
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

function claveNoVerificada(contrato: ContratoConProveedor): string {
  const limpio = contrato.proveedor.id.trim();
  return limpio || contrato.id;
}

/**
 * Reemplaza en un corte de contratos todo `proveedor.id` que no corresponda a
 * una persona jurídica verificada según `esProveedorJuridicoVerificado` (el
 * mismo predicado usado por la exportación OCDS) por un ordinal opaco
 * `persona-<n>` ordenado por primer contrato. Si `proveedor.id` está vacío o en
 * blanco, se usa `c.id` como clave para no colapsar contratos distintos.
 */
export function sanearContratos<T extends ContratoConProveedor>(
  contratos: readonly T[],
  nitsVerificados?: ReadonlySet<string>,
): {
  contratos: T[];
  reemplazados: number;
  nombresRetenidos: number;
  proveedoresUnicos: number;
} {
  const entradas: Array<{ contratoId: string; clave: string }> = [];
  for (const c of contratos) {
    if (!esProveedorJuridicoVerificado(c.proveedor, nitsVerificados)) {
      entradas.push({ contratoId: c.id, clave: claveNoVerificada(c) });
    }
  }
  const mapa = asignarIdsOpacosProveedores(entradas);
  let reemplazados = 0;
  let nombresRetenidos = 0;
  const saneados = contratos.map((c) => {
    const verificada = esProveedorJuridicoVerificado(
      c.proveedor,
      nitsVerificados,
    );
    const nuevoId = verificada
      ? c.proveedor.id
      : (mapa.get(claveNoVerificada(c)) ?? c.proveedor.id);
    if (!verificada && nuevoId !== undefined) reemplazados += 1;
    let nuevoNombre = c.proveedor.nombre;
    if (
      typeof nuevoNombre === "string" &&
      nuevoNombre.trim().length > 0 &&
      !nombrePublicable({
        clase: "proveedor",
        id: nuevoId,
        nombre: nuevoNombre,
        verificacion: verificada ? { tipoPersona: "juridica" } : null,
      })
    ) {
      nuevoNombre =
        c.proveedor.tipo === "natural"
          ? ETIQUETA_PERSONA_NATURAL
          : ETIQUETA_NOMBRE_RESERVADO;
      nombresRetenidos += 1;
    }
    if (nuevoId === c.proveedor.id && nuevoNombre === c.proveedor.nombre) {
      return c;
    }
    return {
      ...c,
      proveedor: {
        ...c.proveedor,
        id: nuevoId,
        ...(nuevoNombre !== undefined ? { nombre: nuevoNombre } : {}),
      },
    };
  });
  return {
    contratos: saneados,
    reemplazados,
    nombresRetenidos,
    proveedoresUnicos: mapa.size,
  };
}

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return false;
  }
  const proto = Object.getPrototypeOf(valor);
  return proto === Object.prototype || proto === null;
}

export interface OpcionesSanearDirectorio {
  renombrar?: (origen: string, destino: string) => Promise<void>;
}

/**
 * Lee y valida `contratos.json`, `proveedores.json` y `publicacion.json` antes
 * de escribir nada, genera ambos archivos en temporales del mismo directorio y
 * los reemplaza por `rename` (`contratos.json` al final). Si falla el segundo
 * `rename`, revierte `publicacion.json` a su contenido original y limpia los
 * temporales para dejar ambos archivos intactos.
 */
export async function sanearDirectorio(
  directorio: string,
  opciones: OpcionesSanearDirectorio = {},
): Promise<{
  contratosTotal: number;
  reemplazados: number;
  cambiados: number;
  nombresRetenidos: number;
  proveedoresUnicos: number;
}> {
  const renombrar = opciones.renombrar ?? rename;
  const rutaContratos = join(directorio, "contratos.json");
  const rutaProveedores = join(directorio, "proveedores.json");
  const rutaPublicacion = join(directorio, "publicacion.json");

  const [crudoContratos, crudoProveedores, crudoPublicacion] =
    await Promise.all([
      readFile(rutaContratos, "utf8"),
      readFile(rutaProveedores, "utf8"),
      readFile(rutaPublicacion, "utf8"),
    ]);

  const originales = JSON.parse(crudoContratos) as unknown;
  if (!Array.isArray(originales)) {
    throw new Error("contratos.json no contiene un arreglo válido.");
  }
  const listaProveedores = JSON.parse(crudoProveedores) as unknown;
  if (!Array.isArray(listaProveedores)) {
    throw new Error("proveedores.json no contiene un arreglo válido.");
  }
  const publicacion = JSON.parse(crudoPublicacion) as unknown;
  if (!esObjetoPlano(publicacion) || !esObjetoPlano(publicacion.archivos)) {
    throw new Error("publicacion.json no contiene un objeto archivos válido.");
  }

  const nitsVerificados = new Set<string>();
  for (const p of listaProveedores as Array<{ nit?: string }>) {
    const nit = normalizarNitPublico(p.nit);
    if (nit) nitsVerificados.add(nit);
  }
  const contratosEntrada = originales as ContratoConProveedor[];
  const { contratos, reemplazados, nombresRetenidos, proveedoresUnicos } =
    sanearContratos(contratosEntrada, nitsVerificados);
  let cambiados = 0;
  for (let i = 0; i < contratosEntrada.length; i++) {
    if (contratosEntrada[i].proveedor.id !== contratos[i].proveedor.id) {
      cambiados += 1;
    }
  }

  const textoContratos = `${JSON.stringify(contratos, null, 2)}\n`;
  const huella = createHash("sha256").update(textoContratos).digest("hex");
  const publicacionActualizada = {
    ...publicacion,
    archivos: {
      ...publicacion.archivos,
      "contratos.json": huella,
    },
  };
  const textoPublicacion = `${JSON.stringify(publicacionActualizada, null, 2)}\n`;

  const sufijo = `${process.pid}.${randomUUID()}`;
  const tmpPublicacion = join(directorio, `.publicacion.json.tmp.${sufijo}`);
  const tmpContratos = join(directorio, `.contratos.json.tmp.${sufijo}`);
  const tmpRollback = join(directorio, `.publicacion.rollback.tmp.${sufijo}`);
  let publicacionReemplazada = false;
  try {
    await writeFile(tmpPublicacion, textoPublicacion, "utf8");
    await writeFile(tmpContratos, textoContratos, "utf8");
    await renombrar(tmpPublicacion, rutaPublicacion);
    publicacionReemplazada = true;
    await renombrar(tmpContratos, rutaContratos);
  } catch (error) {
    if (publicacionReemplazada) {
      try {
        await writeFile(tmpRollback, crudoPublicacion, "utf8");
        await rename(tmpRollback, rutaPublicacion);
      } catch {
        await writeFile(rutaPublicacion, crudoPublicacion, "utf8").catch(
          () => {},
        );
      }
    }
    await Promise.all([
      rm(tmpPublicacion, { force: true }),
      rm(tmpContratos, { force: true }),
      rm(tmpRollback, { force: true }),
    ]);
    throw error;
  }

  return {
    contratosTotal: contratos.length,
    reemplazados,
    cambiados,
    nombresRetenidos,
    proveedoresUnicos,
  };
}

if (import.meta.main) {
  const directorio =
    process.argv[2] ??
    join(import.meta.dir, "../../apps/web/public/datos/sismo");
  console.log(JSON.stringify(await sanearDirectorio(directorio)));
}
