import { createHash, randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { chmod, mkdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import {
  exigirPrivacidadSalida,
  type IdentidadAnonimizada,
} from "./transformar";

const REPO_RAIZ = resolve(import.meta.dir, "../..");
const REPO_RAIZ_REAL = realpathSync(REPO_RAIZ);

export const DIRECTORIO_PUBLICO_DEFECTO = join(
  REPO_RAIZ,
  "apps/web/public/datos/sismo",
);

/**
 * Directorio de staging siempre fuera del árbol del repositorio (estado/temp
 * del sistema operativo, modo 0700). Cualquier sobrescritura que resuelva
 * dentro de la raíz del repositorio (léxica o real) se rechaza.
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

function esSubruta(candidata: string, raiz: string): boolean {
  const rel = relative(raiz, candidata);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function resolverRutaRealMasCercana(ruta: string): string {
  const abs = resolve(ruta);
  const pendientes: string[] = [];
  let actual = abs;
  while (!existsSync(actual)) {
    const padre = dirname(actual);
    if (padre === actual) return abs;
    pendientes.unshift(basename(actual));
    actual = padre;
  }
  const baseReal = realpathSync(actual);
  return pendientes.length ? join(baseReal, ...pendientes) : baseReal;
}

function validarStagingFueraDeRepo(stagingDir: string): string {
  const lexica = resolve(stagingDir);
  if (esSubruta(lexica, REPO_RAIZ) || esSubruta(lexica, REPO_RAIZ_REAL)) {
    throw new Error("ERR_STAGING_EN_REPO");
  }
  const real = resolverRutaRealMasCercana(lexica);
  if (esSubruta(real, REPO_RAIZ) || esSubruta(real, REPO_RAIZ_REAL)) {
    throw new Error("ERR_STAGING_EN_REPO");
  }
  return lexica;
}

function resolverDirectorios(opciones?: OpcionesPublicacion) {
  const stagingCrudo =
    opciones?.stagingDir ??
    process.env.CONTROL_VIVO_STAGING_DIR ??
    DIRECTORIO_STAGING_DEFECTO;
  const stagingDir = validarStagingFueraDeRepo(stagingCrudo);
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
    throw new Error("ERR_NOMBRE_ARCHIVO");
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
 * Escribe un candidato exclusivamente en el staging fuera del repositorio.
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
 * Persiste el conjunto de identidades anonimizadas en staging (fuera del
 * repositorio, modo 0600, atado al SHA-256 de `contratos.json`).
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
    throw new Error("ERR_MANIFIESTO_AUSENTE");
  }
  let manifiesto: ManifiestoIdentidades;
  try {
    manifiesto = JSON.parse(
      readFileSync(identidadesPath, "utf8"),
    ) as ManifiestoIdentidades;
  } catch {
    throw new Error("ERR_MANIFIESTO_INVALIDO");
  }
  if (
    !manifiesto ||
    typeof manifiesto.contratosSha256 !== "string" ||
    !Array.isArray(manifiesto.identidades) ||
    manifiesto.identidades.length === 0
  ) {
    throw new Error("ERR_MANIFIESTO_INVALIDO");
  }

  const rutaContratos = join(candidatoDir, "contratos.json");
  if (!existsSync(rutaContratos)) {
    throw new Error("ERR_CONTRATOS_AUSENTE");
  }
  if (sha256(readFileSync(rutaContratos)) !== manifiesto.contratosSha256) {
    throw new Error("ERR_MANIFIESTO_HASH");
  }

  return manifiesto;
}

/**
 * Verifica en CI que el directorio público contiene exactamente los archivos
 * registrados en `publicacion.json` con sus valores SHA-256. Los diagnósticos
 * solo emiten código de error e índice (nunca rutas ni mensajes del FS).
 */
export function verificarLibroMayorPublicacion(
  publicDir = DIRECTORIO_PUBLICO_DEFECTO,
): LibroMayorPublicacion {
  const rutaLibro = join(publicDir, ARCHIVO_LIBRO_MAYOR);
  if (!existsSync(rutaLibro)) {
    throw new Error("ERR_LIBRO_AUSENTE");
  }
  let libro: LibroMayorPublicacion;
  try {
    libro = JSON.parse(
      readFileSync(rutaLibro, "utf8"),
    ) as LibroMayorPublicacion;
  } catch {
    throw new Error("ERR_LIBRO_INVALIDO");
  }
  if (
    !libro ||
    libro.algoritmo !== "sha256" ||
    !libro.archivos ||
    typeof libro.archivos !== "object"
  ) {
    throw new Error("ERR_LIBRO_INVALIDO");
  }

  const entradasDisco = readdirSync(publicDir)
    .filter((f) => f !== ARCHIVO_LIBRO_MAYOR)
    .sort();
  const entradasLibro = Object.keys(libro.archivos).sort();

  const fueraDelLibro = entradasDisco.filter((f) => !(f in libro.archivos));
  if (fueraDelLibro.length > 0) {
    throw new Error(`ERR_LIBRO_EXTRA:${fueraDelLibro.length}`);
  }

  const ausentesEnDisco = entradasLibro.filter(
    (f) => !entradasDisco.includes(f),
  );
  if (ausentesEnDisco.length > 0) {
    throw new Error(`ERR_LIBRO_FALTANTE:${ausentesEnDisco.length}`);
  }

  for (let i = 0; i < entradasDisco.length; i++) {
    const nombre = entradasDisco[i];
    const ruta = join(publicDir, nombre);
    const info = lstatSync(ruta);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new Error(`ERR_LIBRO_ENTRADA:#${i + 1}`);
    }
    if (sha256(readFileSync(ruta)) !== libro.archivos[nombre]) {
      throw new Error(`ERR_LIBRO_HASH:#${i + 1}`);
    }
  }

  return libro;
}

async function esperarTrasPrimeraCopiaSiPrueba(): Promise<void> {
  const marcador = process.env.CONTROL_VIVO_ESPERAR_TRAS_PRIMERA_COPIA;
  if (!marcador) return;
  await writeFile(marcador, "listo\n");
  await new Promise<void>((resolveWait) => {
    process.stdin.resume();
    process.stdin.once("end", () => resolveWait());
    process.stdin.once("close", () => resolveWait());
  });
}

/**
 * Copia archivos verificados desde staging (fuera del repositorio) hacia el
 * directorio público y escribe `publicacion.json` al final.
 *
 * - Nunca crea directorios temporales, de respaldo ni manifiestos dentro del
 *   repositorio (el candidato se arma y verifica dentro de `stagingDir`).
 * - Ejecuta una comprobación de mejor esfuerzo sobre los bytes crudos y los
 *   nombres de archivo de todo el candidato antes de copiar.
 * - Escribe `publicacion.json` al final: una corrida interrumpida deja solo
 *   archivos públicos y un estado que `verificarLibroMayorPublicacion` rechaza.
 */
export async function publicarDesdeStaging(
  opciones?: OpcionesPublicacion,
): Promise<number> {
  const { stagingDir, salidaDir, identidadesPath, publicDir } =
    resolverDirectorios(opciones);

  const entradasStaging = existsSync(salidaDir)
    ? readdirSync(salidaDir).sort()
    : [];

  await asegurarDirectorioPrivado(stagingDir);
  const candidatoDir = join(
    stagingDir,
    `.candidato-${process.pid}-${randomUUID()}`,
  );
  await asegurarDirectorioPrivado(candidatoDir);

  try {
    // 1. Copiar archivos conservados de la publicación actual al candidato (fuera del repo).
    if (existsSync(publicDir)) {
      const actuales = readdirSync(publicDir).sort();
      for (let i = 0; i < actuales.length; i++) {
        const nombre = actuales[i];
        if (nombre === ARCHIVO_LIBRO_MAYOR || nombre.startsWith(".")) continue;
        const ruta = join(publicDir, nombre);
        const info = lstatSync(ruta);
        if (info.isSymbolicLink() || !info.isFile()) {
          throw new Error(`ERR_ENTRADA_PUBLICA:#${i + 1}`);
        }
        copyFileSync(ruta, join(candidatoDir, nombre));
      }
    }

    // 2. Superponer archivos de staging rechazando enlaces simbólicos o entradas no regulares.
    for (let i = 0; i < entradasStaging.length; i++) {
      const nombre = entradasStaging[i];
      if (nombre === ARCHIVO_LIBRO_MAYOR || nombre.startsWith(".")) {
        throw new Error(`ERR_ENTRADA_STAGING:#${i + 1}`);
      }
      const ruta = join(salidaDir, nombre);
      const info = lstatSync(ruta);
      if (info.isSymbolicLink() || !info.isFile()) {
        throw new Error(`ERR_ENTRADA_STAGING:#${i + 1}`);
      }
      copyFileSync(ruta, join(candidatoDir, nombre));
    }

    const entradasCandidato = readdirSync(candidatoDir).sort();
    if (entradasCandidato.length === 0) {
      throw new Error("ERR_CANDIDATO_VACIO");
    }

    // 3. Verificar el manifiesto de identidades contra contratos.json en el candidato.
    const manifiesto = cargarManifiestoIdentidades(
      identidadesPath,
      candidatoDir,
    );

    // 4. Leer bytes crudos y calcular SHA-256 de todo el candidato.
    const bytesPorArchivo: Record<string, Uint8Array> = {};
    const hashes: Record<string, string> = {};
    for (const nombre of entradasCandidato) {
      const bytes = readFileSync(join(candidatoDir, nombre));
      bytesPorArchivo[nombre] = bytes;
      hashes[nombre] = sha256(bytes);
    }

    // 5. Comprobación de mejor esfuerzo sobre bytes crudos y nombres de archivo.
    exigirPrivacidadSalida(bytesPorArchivo, manifiesto.identidades);

    // 6. Copiar únicamente los archivos finales verificados al directorio público.
    await mkdir(publicDir, { recursive: true });
    let copiados = 0;
    for (const nombre of entradasStaging) {
      copyFileSync(join(candidatoDir, nombre), join(publicDir, nombre));
      copiados += 1;
      if (copiados === 1) {
        await esperarTrasPrimeraCopiaSiPrueba();
      }
    }

    // 7. Escribir el libro mayor SHA-256 al final.
    const libroMayor: LibroMayorPublicacion = {
      algoritmo: "sha256",
      archivos: hashes,
    };
    await Bun.write(
      join(publicDir, ARCHIVO_LIBRO_MAYOR),
      `${JSON.stringify(libroMayor, null, 2)}\n`,
    );

    // 8. Limpiar la cola de staging solo tras completar la escritura del libro mayor.
    for (const nombre of entradasStaging) {
      const ruta = join(salidaDir, nombre);
      if (existsSync(ruta)) await unlink(ruta);
    }

    return entradasCandidato.length;
  } finally {
    if (existsSync(candidatoDir)) {
      rmSync(candidatoDir, { recursive: true, force: true });
    }
  }
}

if (import.meta.main) {
  try {
    const total = await publicarDesdeStaging();
    console.log(`OK_PUBLICACION:${total}`);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    const codigo = /^ERR_[A-Z0-9_]+(?::[^\s/\\]+)?$/.test(msg)
      ? msg
      : "ERR_PUBLICACION_FALLIDA";
    console.error(codigo);
    process.exit(1);
  }
}
