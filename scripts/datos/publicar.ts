import { createHash, randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  unlinkSync,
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
  sep,
} from "node:path";
import {
  exigirPrivacidadSalida,
  type IdentidadAnonimizada,
} from "./transformar";

const REPO_RAIZ_DEFECTO = resolve(import.meta.dir, "../..");

export const DIRECTORIO_PUBLICO_DEFECTO = join(
  REPO_RAIZ_DEFECTO,
  "apps/web/public/datos/sismo",
);

/**
 * Directorio de staging siempre fuera del árbol del repositorio (estado/temp
 * del sistema operativo, modo 0700). Cualquier sobrescritura cuyo destino real
 * no quede fuera de la raíz del repositorio se rechaza.
 */
export const DIRECTORIO_STAGING_DEFECTO = join(
  process.env.XDG_STATE_HOME || tmpdir(),
  "control-vivo-staging-sismo",
);

export const ARCHIVO_LIBRO_MAYOR = "publicacion.json";
export const ARCHIVO_IDENTIDADES = ".identidades-anonimizadas.json";
const SUBDIR_SALIDA = "salida";
const DIRECTORIOS_OMITIDOS_BUSQUEDA = new Set([
  ".git",
  "node_modules",
  ".next",
  ".turbo",
]);

export interface OpcionesPublicacion {
  stagingDir?: string;
  publicDir?: string;
  repoRoot?: string;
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

/**
 * Devuelve true únicamente si `staging` (resuelto con realpath) queda fuera de
 * `root` (resuelto con realpath): `rel === ".."`, `rel.startsWith(".." + sep)`
 * o `isAbsolute(rel)`. Así un directorio dentro del checkout llamado `..state`
 * (`rel === "..state"`) se clasifica como interior y se rechaza.
 */
export function esStagingFueraDeRaiz(
  stagingDir: string,
  repoRoot = REPO_RAIZ_DEFECTO,
): boolean {
  const rootReal = resolverRutaRealMasCercana(repoRoot);
  const stagingReal = resolverRutaRealMasCercana(stagingDir);
  const rel = relative(rootReal, stagingReal);
  return rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel);
}

export function validarStagingFueraDeRepo(
  stagingDir: string,
  repoRoot = REPO_RAIZ_DEFECTO,
): string {
  if (!esStagingFueraDeRaiz(stagingDir, repoRoot)) {
    throw new Error("ERR_STAGING_EN_REPO");
  }
  return resolverRutaRealMasCercana(stagingDir);
}

/**
 * Verifica que no exista ningún manifiesto `.identidades-anonimizadas.json`
 * en ningún nivel del checkout del repositorio (p. ej. de versiones previas).
 */
export function existeManifiestoEnCheckout(
  repoRoot = REPO_RAIZ_DEFECTO,
): boolean {
  const cola: string[] = [resolve(repoRoot)];
  while (cola.length > 0) {
    const dir = cola.pop();
    if (!dir || !existsSync(dir)) continue;
    let entradas: string[];
    try {
      entradas = readdirSync(dir);
    } catch {
      continue;
    }
    for (const nombre of entradas) {
      if (nombre === ARCHIVO_IDENTIDADES) return true;
      if (DIRECTORIOS_OMITIDOS_BUSQUEDA.has(nombre)) continue;
      const ruta = join(dir, nombre);
      try {
        const info = lstatSync(ruta);
        if (!info.isSymbolicLink() && info.isDirectory()) {
          cola.push(ruta);
        }
      } catch {
        // Ignorar entradas transitorias ilegibles durante el recorrido.
      }
    }
  }
  return false;
}

function resolverDirectorios(opciones?: OpcionesPublicacion) {
  const repoRoot =
    opciones?.repoRoot ??
    process.env.CONTROL_VIVO_REPO_ROOT ??
    REPO_RAIZ_DEFECTO;
  const stagingCrudo =
    opciones?.stagingDir ??
    process.env.CONTROL_VIVO_STAGING_DIR ??
    DIRECTORIO_STAGING_DEFECTO;
  const stagingDir = validarStagingFueraDeRepo(stagingCrudo, repoRoot);
  const publicDir =
    opciones?.publicDir ??
    process.env.CONTROL_VIVO_PUBLIC_DIR ??
    DIRECTORIO_PUBLICO_DEFECTO;
  return {
    repoRoot,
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

async function esperarEnFaseSiPrueba(faseActual: string): Promise<void> {
  const faseObjetivo = process.env.CONTROL_VIVO_PAUSA_FASE;
  const marcador = process.env.CONTROL_VIVO_MARCADOR_FASE;
  if (!faseObjetivo || !marcador || faseObjetivo !== faseActual) return;
  await writeFile(marcador, `${faseActual}\n`);
  await new Promise<void>((resolveWait) => {
    process.stdin.resume();
    process.stdin.once("end", () => resolveWait());
    process.stdin.once("close", () => resolveWait());
  });
}

/**
 * Publica archivos desde staging (fuera del repositorio) en tres fases
 * ordenadas tras armar y verificar el candidato fuera del repositorio:
 *  (i)   elimina `publicacion.json` primero y luego los archivos propios del
 *        corte anterior en el directorio público;
 *  (ii)  copia cada archivo verificado del candidato al directorio público;
 *  (iii) escribe `publicacion.json` (libro mayor SHA-256) al final.
 *
 * Garantía ante interrupción: como `publicacion.json` se elimina antes de
 * modificar cualquier archivo de datos, toda corrida interrumpida falla
 * `verificarLibroMayorPublicacion` y no puede pasar CI; además, en cualquier
 * punto de interrupción cada archivo presente en el directorio público es
 * idéntico byte a byte al corte anterior ya comprometido o al corte nuevo
 * verificado (nunca un tercer contenido). Mientras la corrida no se repita
 * pueden quedar en disco archivos del corte anterior.
 */
export async function publicarDesdeStaging(
  opciones?: OpcionesPublicacion,
): Promise<number> {
  const { repoRoot, stagingDir, salidaDir, identidadesPath, publicDir } =
    resolverDirectorios(opciones);

  if (existeManifiestoEnCheckout(repoRoot)) {
    throw new Error(
      "ERR_MANIFIESTO_EN_REPO:elimine .identidades-anonimizadas.json del checkout y vuelva a ejecutar",
    );
  }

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
    // Armar candidato fuera del repositorio (archivos conservados + staging).
    const archivosPropiosActuales: string[] = [];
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
        archivosPropiosActuales.push(nombre);
        copyFileSync(ruta, join(candidatoDir, nombre));
      }
    }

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

    const manifiesto = cargarManifiestoIdentidades(
      identidadesPath,
      candidatoDir,
    );

    const bytesPorArchivo: Record<string, Uint8Array> = {};
    const hashes: Record<string, string> = {};
    for (const nombre of entradasCandidato) {
      const bytes = readFileSync(join(candidatoDir, nombre));
      bytesPorArchivo[nombre] = bytes;
      hashes[nombre] = sha256(bytes);
    }

    // Comprobación de mejor esfuerzo sobre bytes crudos y nombres de archivo.
    exigirPrivacidadSalida(bytesPorArchivo, manifiesto.identidades);

    await mkdir(publicDir, { recursive: true });

    // Fase (i): eliminar libro mayor primero y luego cada archivo propio del corte anterior.
    const rutaLibro = join(publicDir, ARCHIVO_LIBRO_MAYOR);
    if (existsSync(rutaLibro)) {
      unlinkSync(rutaLibro);
    }
    for (let i = 0; i < archivosPropiosActuales.length; i++) {
      const nombre = archivosPropiosActuales[i];
      const ruta = join(publicDir, nombre);
      if (existsSync(ruta)) unlinkSync(ruta);
      if (i === 0) {
        await esperarEnFaseSiPrueba("durante_borrado");
      }
    }
    await esperarEnFaseSiPrueba("tras_borrado");

    // Fase (ii): copiar todos los archivos verificados del candidato.
    for (let i = 0; i < entradasCandidato.length; i++) {
      const nombre = entradasCandidato[i];
      copyFileSync(join(candidatoDir, nombre), join(publicDir, nombre));
      if (i === 0) {
        await esperarEnFaseSiPrueba("tras_primera_copia");
      }
      if (i === entradasCandidato.length - 1) {
        await esperarEnFaseSiPrueba("tras_ultima_copia");
      }
    }

    // Fase (iii): escribir el libro mayor SHA-256 al final.
    const libroMayor: LibroMayorPublicacion = {
      algoritmo: "sha256",
      archivos: hashes,
    };
    await Bun.write(rutaLibro, `${JSON.stringify(libroMayor, null, 2)}\n`);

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
    const codigo =
      msg.startsWith("ERR_MANIFIESTO_EN_REPO:") ||
      /^ERR_[A-Z0-9_]+(?::[^\s/\\]+)?$/.test(msg)
        ? msg
        : "ERR_PUBLICACION_FALLIDA";
    console.error(codigo);
    process.exit(1);
  }
}
