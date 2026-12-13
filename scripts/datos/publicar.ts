import { createHash, randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { chmod, mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  ARCHIVOS_DATOS_CONOCIDOS,
  etiquetaSeguraArchivo,
  exigirPrivacidadSalida,
  type IdentidadAnonimizada,
} from "./transformar";

export const DIRECTORIO_PUBLICO_DEFECTO = join(
  import.meta.dir,
  "../../apps/web/public/datos/sismo",
);

/**
 * Directorio de staging fuera del árbol del repositorio (ubicación de estado/temp
 * del sistema operativo, permisos 0700), sobrescribible por variable de entorno
 * para pruebas. Nunca deja archivos privados donde un commit o un despliegue
 * puedan incluirlos.
 */
export const DIRECTORIO_STAGING_DEFECTO = join(
  process.env.XDG_STATE_HOME || tmpdir(),
  "control-vivo-staging-sismo",
);

export const ARCHIVO_LIBRO_MAYOR = "publicacion.json";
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

export interface LibroMayorPublicacion {
  algoritmo: "sha256";
  archivos: Record<string, string>;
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
    limpio === ARCHIVO_LIBRO_MAYOR ||
    limpio.includes("/") ||
    limpio.includes("\\")
  ) {
    throw new Error("Nombre de archivo inválido para publicación.");
  }
  return limpio;
}

function sha256(contenido: string | Uint8Array): string {
  return createHash("sha256").update(contenido).digest("hex");
}

async function asegurarDirectorioPrivado(ruta: string): Promise<void> {
  await mkdir(ruta, { recursive: true, mode: 0o700 });
  await chmod(ruta, 0o700);
}

/**
 * Lectura de solo consulta de un archivo ya publicado.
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
  const { stagingDir, salidaDir } = resolverDirectorios(opciones);
  await asegurarDirectorioPrivado(stagingDir);
  await asegurarDirectorioPrivado(salidaDir);
  const destino = join(salidaDir, nombre);
  await Bun.write(destino, contenido);
  return destino;
}

/**
 * Persiste el conjunto de identidades anonimizadas en staging (fuera del árbol
 * del repositorio, fuera de `salida/`, con permisos 0600 y atado al SHA-256 de
 * `contratos.json`) para que toda ejecución posterior valide contra el mismo
 * conjunto exacto antes de publicar.
 */
export async function guardarIdentidadesAnonimizadas(
  identidades: readonly IdentidadAnonimizada[],
  contratosJson: string | Uint8Array,
  corteDatos: string,
  opciones?: OpcionesPublicacion,
): Promise<void> {
  const { stagingDir, identidadesPath } = resolverDirectorios(opciones);
  await asegurarDirectorioPrivado(stagingDir);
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
  candidatoDir: string,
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

  const rutaContratos = join(candidatoDir, "contratos.json");
  if (!existsSync(rutaContratos)) {
    throw new Error(
      "Publicación rechazada: falta contratos.json en el directorio candidato para verificar el manifiesto de identidades.",
    );
  }
  const hashActual = sha256(readFileSync(rutaContratos));
  if (hashActual !== manifiesto.contratosSha256) {
    throw new Error(
      "Publicación rechazada: el manifiesto de identidades anonimizadas en staging no coincide con el SHA-256 de contratos.json.",
    );
  }

  return manifiesto;
}

/**
 * Verifica que el directorio público coincida exactamente con su libro mayor
 * SHA-256 (`publicacion.json`), escrito únicamente por la compuerta tras un
 * escaneo limpio. Falla si falta algún archivo, sobra algún archivo no
 * registrado o cambia un solo byte respecto al hash registrado.
 */
export function verificarLibroMayorPublicacion(
  publicDir = DIRECTORIO_PUBLICO_DEFECTO,
): LibroMayorPublicacion {
  const rutaLibro = join(publicDir, ARCHIVO_LIBRO_MAYOR);
  if (!existsSync(rutaLibro)) {
    throw new Error(
      `Libro mayor de publicación ausente (${ARCHIVO_LIBRO_MAYOR}).`,
    );
  }
  let libro: LibroMayorPublicacion;
  try {
    libro = JSON.parse(
      readFileSync(rutaLibro, "utf8"),
    ) as LibroMayorPublicacion;
  } catch {
    throw new Error(
      `Libro mayor de publicación ilegible (${ARCHIVO_LIBRO_MAYOR}).`,
    );
  }
  if (
    !libro ||
    libro.algoritmo !== "sha256" ||
    !libro.archivos ||
    typeof libro.archivos !== "object"
  ) {
    throw new Error(
      `Formato inválido del libro mayor de publicación (${ARCHIVO_LIBRO_MAYOR}).`,
    );
  }

  const entradasDisco = readdirSync(publicDir)
    .filter((f) => f !== ARCHIVO_LIBRO_MAYOR)
    .sort();
  const entradasLibro = Object.keys(libro.archivos).sort();

  const faltantesEnLibro = entradasDisco.filter((f) => !(f in libro.archivos));
  if (faltantesEnLibro.length > 0) {
    throw new Error(
      `Archivos en el directorio público fuera del libro mayor: ${faltantesEnLibro.length} archivo(s).`,
    );
  }

  const faltantesEnDisco = entradasLibro.filter(
    (f) => !entradasDisco.includes(f),
  );
  if (faltantesEnDisco.length > 0) {
    throw new Error(
      `Archivos registrados en el libro mayor ausentes en disco: ${faltantesEnDisco.length} archivo(s).`,
    );
  }

  for (let i = 0; i < entradasDisco.length; i++) {
    const nombre = entradasDisco[i];
    const ruta = join(publicDir, nombre);
    if (!statSync(ruta).isFile()) {
      throw new Error(
        `Entrada no permitida en directorio público (${etiquetaSeguraArchivo(nombre, i + 1)}).`,
      );
    }
    const actual = sha256(readFileSync(ruta));
    if (actual !== libro.archivos[nombre]) {
      throw new Error(
        `Hash SHA-256 distinto del libro mayor en ${etiquetaSeguraArchivo(nombre, i + 1)}.`,
      );
    }
  }

  return libro;
}

async function esperarAntesDeIntercambioSiPrueba(): Promise<void> {
  const marcador = process.env.CONTROL_VIVO_ESPERAR_PRE_INTERCAMBIO;
  if (!marcador) return;
  await writeFile(marcador, "listo\n");
  await new Promise<void>((resolve) => {
    process.stdin.resume();
    process.stdin.once("end", () => resolve());
    process.stdin.once("close", () => resolve());
  });
}

/**
 * Única puerta de publicación hacia `apps/web/public/datos/sismo/`.
 *
 * 1. Construye el directorio público candidato completo en un directorio
 *    temporal vecino (archivos conservados de la publicación actual más todos
 *    los archivos presentes en staging).
 * 2. Verifica el conjunto de identidades anonimizadas en staging; si falta o
 *    no coincide con `contratos.json`, rehúsa publicar.
 * 3. Escanea el TEXTO CRUDO de TODOS los archivos del directorio candidato
 *    (conservados y nuevos) y todos sus NOMBRES de archivo contra nombres y
 *    documentos de toda identidad anonimizada. Ante cualquier hallazgo falla
 *    con diagnósticos sin contenido (etiqueta segura, tipo y conteo) y deja el
 *    directorio público intacto.
 * 4. Solo con cero hallazgos escribe `publicacion.json` (SHA-256 de cada
 *    archivo publicado) en el directorio candidato e intercambia el directorio
 *    completo mediante renombrado atómico.
 */
export async function publicarDesdeStaging(
  opciones?: OpcionesPublicacion,
): Promise<string[]> {
  const { salidaDir, identidadesPath, publicDir } =
    resolverDirectorios(opciones);

  const entradasStaging = existsSync(salidaDir)
    ? readdirSync(salidaDir).sort()
    : [];
  const padrePublico = dirname(publicDir);
  await mkdir(padrePublico, { recursive: true });

  const idCorrida = `${process.pid}-${randomUUID()}`;
  const candidatoDir = join(padrePublico, `.candidato-sismo-${idCorrida}`);
  const respaldoDir = join(padrePublico, `.respaldo-sismo-${idCorrida}`);

  await mkdir(candidatoDir, { recursive: true });
  let intercambioHecho = false;

  try {
    // 1. Copiar todos los archivos conservados de la publicación actual (excepto el libro mayor).
    if (existsSync(publicDir)) {
      const actuales = readdirSync(publicDir).sort();
      for (let i = 0; i < actuales.length; i++) {
        const nombre = actuales[i];
        if (nombre === ARCHIVO_LIBRO_MAYOR || nombre.startsWith(".")) continue;
        const ruta = join(publicDir, nombre);
        if (!statSync(ruta).isFile()) continue;
        copyFileSync(ruta, join(candidatoDir, nombre));
      }
    }

    // 2. Superponer todos los archivos presentes en staging (listados desde el directorio).
    for (let i = 0; i < entradasStaging.length; i++) {
      const nombre = entradasStaging[i];
      if (nombre === ARCHIVO_LIBRO_MAYOR || nombre.startsWith(".")) {
        throw new Error(
          `Publicación rechazada: entrada reservada en staging (${etiquetaSeguraArchivo(nombre, i + 1)}).`,
        );
      }
      const ruta = join(salidaDir, nombre);
      if (!statSync(ruta).isFile()) {
        throw new Error(
          `Publicación rechazada: entrada no permitida en staging (${etiquetaSeguraArchivo(nombre, i + 1)}).`,
        );
      }
      copyFileSync(ruta, join(candidatoDir, nombre));
    }

    const entradasCandidato = readdirSync(candidatoDir).sort();
    if (entradasCandidato.length === 0) {
      throw new Error(
        "Publicación rechazada: el directorio candidato está vacío.",
      );
    }

    // 3. Cargar y verificar el manifiesto de identidades anonimizadas contra el candidato.
    const manifiesto = cargarManifiestoIdentidades(
      identidadesPath,
      candidatoDir,
    );

    // 4. Leer texto crudo y hashes de TODOS los archivos del directorio candidato.
    const textosParaAuditoria: Record<string, string> = {};
    const hashes: Record<string, string> = {};
    for (let i = 0; i < entradasCandidato.length; i++) {
      const nombre = entradasCandidato[i];
      const bytes = readFileSync(join(candidatoDir, nombre));
      textosParaAuditoria[nombre] = bytes.toString("utf8");
      hashes[nombre] = sha256(bytes);
    }

    // 5. Escaneo de texto crudo y nombres de archivo sobre TODO el directorio candidato.
    // Si falla, el directorio público no ha sido tocado ni en un solo byte.
    exigirPrivacidadSalida(textosParaAuditoria, manifiesto.identidades);

    // 6. Escribir el libro mayor SHA-256 únicamente tras un escaneo limpio.
    const libroMayor: LibroMayorPublicacion = {
      algoritmo: "sha256",
      archivos: hashes,
    };
    await Bun.write(
      join(candidatoDir, ARCHIVO_LIBRO_MAYOR),
      `${JSON.stringify(libroMayor, null, 2)}\n`,
    );

    await esperarAntesDeIntercambioSiPrueba();

    // 7. Intercambio atómico del directorio completo: actual -> respaldo, candidato -> actual, borrar respaldo.
    const teniaPublico = existsSync(publicDir);
    if (teniaPublico) {
      await rename(publicDir, respaldoDir);
    }
    try {
      await rename(candidatoDir, publicDir);
      intercambioHecho = true;
    } catch (err) {
      if (teniaPublico && existsSync(respaldoDir) && !existsSync(publicDir)) {
        await rename(respaldoDir, publicDir);
      }
      throw err;
    }

    if (existsSync(respaldoDir)) {
      rmSync(respaldoDir, { recursive: true, force: true });
    }

    // 8. Limpiar la cola de staging solo tras completar el intercambio.
    for (const nombre of entradasStaging) {
      const ruta = join(salidaDir, nombre);
      if (existsSync(ruta)) await unlink(ruta);
    }

    return entradasCandidato;
  } finally {
    if (!intercambioHecho && existsSync(candidatoDir)) {
      rmSync(candidatoDir, { recursive: true, force: true });
    }
  }
}

if (import.meta.main) {
  try {
    const publicados = await publicarDesdeStaging();
    const conocidos = publicados.filter((n) => ARCHIVOS_DATOS_CONOCIDOS.has(n));
    const otros = publicados.length - conocidos.length;
    console.log(
      `Publicados ${publicados.length} archivo(s) verificados (${conocidos.length} conocidos, ${otros} adicionales) + ${ARCHIVO_LIBRO_MAYOR}.`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
