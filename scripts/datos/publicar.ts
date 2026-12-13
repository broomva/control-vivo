import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { chmod, mkdir, rename, unlink } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  exigirPrivacidadSalida,
  type IdentidadAnonimizada,
} from "./transformar";

export const DIRECTORIO_PUBLICO_DEFECTO = join(
  import.meta.dir,
  "../../apps/web/public/datos/sismo",
);

export const DIRECTORIO_STAGING_DEFECTO = join(
  import.meta.dir,
  "../../.staging-sismo",
);

const ARCHIVO_IDENTIDADES = ".identidades-anonimizadas.json";
const SUBDIR_SALIDA = "salida";

export interface OpcionesPublicacion {
  stagingDir?: string;
  publicDir?: string;
}

interface ManifiestoIdentidades {
  corteDatos: string;
  contratosSha256: string;
  identidades: IdentidadAnonimizada[];
}

function resolverDirectorios(opciones?: OpcionesPublicacion) {
  const stagingDir =
    opciones?.stagingDir ??
    process.env.CONTROL_VIVO_STAGING_DIR ??
    DIRECTORIO_STAGING_DEFECTO;
  const publicDir =
    opciones?.publicDir ??
    process.env.CONTROL_VIVO_PUBLIC_DIR ??
    DIRECTORIO_PUBLICO_DEFECTO;
  return {
    stagingDir,
    salidaDir: join(stagingDir, SUBDIR_SALIDA),
    identidadesPath: join(stagingDir, ARCHIVO_IDENTIDADES),
    publicDir,
  };
}

function validarNombreArchivo(nombreArchivo: string): string {
  const limpio = basename(nombreArchivo);
  if (
    !limpio ||
    limpio !== nombreArchivo ||
    limpio.startsWith(".") ||
    limpio.includes("/") ||
    limpio.includes("\\")
  ) {
    throw new Error(
      `Nombre de archivo inválido para publicación: ${nombreArchivo}`,
    );
  }
  return limpio;
}

function sha256(contenido: string | Uint8Array): string {
  return createHash("sha256").update(contenido).digest("hex");
}

/**
 * Lectura de solo consulta de un archivo ya publicado. Permite que los scripts
 * emisores lean el corte publicado sin referenciar ni escribir directamente el
 * directorio público.
 */
export async function leerPublicado<T = unknown>(
  nombreArchivo: string,
  opciones?: OpcionesPublicacion,
): Promise<T> {
  const nombre = validarNombreArchivo(nombreArchivo);
  const { publicDir } = resolverDirectorios(opciones);
  return Bun.file(join(publicDir, nombre)).json() as Promise<T>;
}

/**
 * Escribe un candidato a publicación exclusivamente en el directorio de
 * staging (`<stagingDir>/salida/<nombreArchivo>`). Nunca toca el directorio
 * público.
 */
export async function escribirEnStaging(
  nombreArchivo: string,
  contenido: string | Uint8Array,
  opciones?: OpcionesPublicacion,
): Promise<string> {
  const nombre = validarNombreArchivo(nombreArchivo);
  const { salidaDir } = resolverDirectorios(opciones);
  await mkdir(salidaDir, { recursive: true });
  const destino = join(salidaDir, nombre);
  await Bun.write(destino, contenido);
  return destino;
}

/**
 * Persiste el conjunto de identidades anonimizadas en staging (fuera de
 * `salida/`, con permisos 0600 y vinculado al SHA-256 de `contratos.json`)
 * para que toda ejecución posterior (complementos, necesidad, reproducción)
 * valide contra el mismo conjunto exacto antes de publicar.
 */
export async function guardarIdentidadesAnonimizadas(
  identidades: readonly IdentidadAnonimizada[],
  contratosJson: string | Uint8Array,
  corteDatos: string,
  opciones?: OpcionesPublicacion,
): Promise<void> {
  const { stagingDir, identidadesPath } = resolverDirectorios(opciones);
  await mkdir(stagingDir, { recursive: true });
  const manifiesto: ManifiestoIdentidades = {
    corteDatos,
    contratosSha256: sha256(contratosJson),
    identidades: [...identidades],
  };
  await Bun.write(identidadesPath, JSON.stringify(manifiesto));
  await chmod(identidadesPath, 0o600);
}

function cargarManifiestoIdentidades(
  identidadesPath: string,
  salidaDir: string,
  publicDir: string,
): ManifiestoIdentidades {
  if (!existsSync(identidadesPath)) {
    throw new Error(
      "Publicación rechazada: falta el conjunto de identidades anonimizadas en staging. Ejecute primero `bun run datos:sismo`.",
    );
  }
  let manifiesto: ManifiestoIdentidades;
  try {
    manifiesto = JSON.parse(
      readFileSync(identidadesPath, "utf8"),
    ) as ManifiestoIdentidades;
  } catch {
    throw new Error(
      "Publicación rechazada: el manifiesto de identidades anonimizadas en staging es ilegible.",
    );
  }
  if (
    !manifiesto ||
    typeof manifiesto.contratosSha256 !== "string" ||
    !Array.isArray(manifiesto.identidades) ||
    manifiesto.identidades.length === 0
  ) {
    throw new Error(
      "Publicación rechazada: el conjunto de identidades anonimizadas en staging está vacío o incompleto.",
    );
  }

  // Verificar que el manifiesto corresponde exactamente al `contratos.json` del corte actual.
  const rutaContratosStaging = join(salidaDir, "contratos.json");
  const rutaContratosPublico = join(publicDir, "contratos.json");
  const rutaContratos = existsSync(rutaContratosStaging)
    ? rutaContratosStaging
    : existsSync(rutaContratosPublico)
      ? rutaContratosPublico
      : null;
  if (!rutaContratos) {
    throw new Error(
      "Publicación rechazada: no existe `contratos.json` ni en staging ni en el directorio público para verificar el manifiesto de identidades.",
    );
  }
  const hashActual = sha256(readFileSync(rutaContratos));
  if (hashActual !== manifiesto.contratosSha256) {
    throw new Error(
      "Publicación rechazada: el manifiesto de identidades anonimizadas en staging no coincide con el SHA-256 de `contratos.json`.",
    );
  }

  return manifiesto;
}

/**
 * Única puerta de publicación hacia `apps/web/public/datos/sismo/`.
 *
 * 1. Lista TODOS los archivos del directorio de staging leyendo el directorio
 *    (nunca desde una lista fija de nombres).
 * 2. Carga y verifica el conjunto de identidades anonimizadas (nombres y
 *    documentos); si falta o no corresponde al corte, rehúsa publicar.
 * 3. Escanea cada archivo de staging contra nombres y documentos anonimizados.
 *    Ante cualquier hallazgo falla nombrando archivo, ruta y tipo (nunca el
 *    nombre ni el documento) y deja el directorio público intacto.
 * 4. Solo con cero hallazgos promueve atómicamente los archivos al directorio
 *    público y limpia la cola de staging.
 */
export async function publicarDesdeStaging(
  opciones?: OpcionesPublicacion,
): Promise<string[]> {
  const { salidaDir, identidadesPath, publicDir } =
    resolverDirectorios(opciones);

  if (!existsSync(salidaDir)) {
    throw new Error(
      "Publicación rechazada: el directorio de staging no existe o está vacío.",
    );
  }

  const entradas = readdirSync(salidaDir).sort();
  if (entradas.length === 0) {
    throw new Error(
      "Publicación rechazada: no hay archivos en staging para publicar.",
    );
  }

  const manifiesto = cargarManifiestoIdentidades(
    identidadesPath,
    salidaDir,
    publicDir,
  );

  // Leer y escanear TODOS los archivos encontrados en staging (JSON o texto plano).
  const archivosParaAuditoria: Record<string, unknown> = {};
  const buffers = new Map<string, Uint8Array>();

  for (const nombre of entradas) {
    const ruta = join(salidaDir, nombre);
    const info = statSync(ruta);
    if (!info.isFile()) {
      throw new Error(
        `Publicación rechazada: entrada no permitida en staging (${nombre}).`,
      );
    }
    const bytes = readFileSync(ruta);
    buffers.set(nombre, bytes);
    const texto = bytes.toString("utf8");
    if (nombre.endsWith(".json")) {
      try {
        archivosParaAuditoria[nombre] = JSON.parse(texto);
      } catch {
        throw new Error(
          `Publicación rechazada: JSON inválido en staging (${nombre}).`,
        );
      }
    } else {
      archivosParaAuditoria[nombre] = texto;
    }
  }

  // Escaneo obligatorio sobre nombres Y documentos de toda identidad anonimizada.
  // Si falla, el directorio público no ha sido tocado ni en un solo byte.
  exigirPrivacidadSalida(archivosParaAuditoria, manifiesto.identidades);

  // Promoción atómica al directorio público únicamente tras cero hallazgos.
  await mkdir(publicDir, { recursive: true });
  const promovidos: string[] = [];
  for (const nombre of entradas) {
    const bytes = buffers.get(nombre);
    if (!bytes) continue;
    const destino = join(publicDir, nombre);
    const temporal = join(publicDir, `.${nombre}.${process.pid}.tmp`);
    await Bun.write(temporal, bytes);
    await rename(temporal, destino);
    await unlink(join(salidaDir, nombre));
    promovidos.push(nombre);
  }

  return promovidos;
}

if (import.meta.main) {
  try {
    const promovidos = await publicarDesdeStaging();
    console.log(
      `Publicados ${promovidos.length} archivo(s) verificados: ${promovidos.join(", ")}`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
