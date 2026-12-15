import { z } from "zod";
import { validarEntradaMemoria } from "./memoria-privacidad";

const MAX_ARCHIVO = 16 * 1024;
const MAX_ESPACIO = 64 * 1024;
const MAX_ARCHIVOS = 24;

// Solo nombres relativos. Ninguna clave puede referirse al prototipo del mapa.
const ruta = z
  .string()
  .max(128)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*(\/[a-zA-Z0-9][a-zA-Z0-9_.-]*){0,5}$/)
  .refine((s) => !s.split("/").some((p) => p in Object.prototype));

export const entradaTaller = z.strictObject({
  accion: z.enum(["listar", "leer", "guardar", "eliminar", "bash"]),
  ruta: ruta.optional(),
  contenido: z.string().max(MAX_ARCHIVO).optional(),
  comando: z.string().min(1).max(4096).optional(),
  conservar: z.array(ruta).max(6).optional(),
});
type EntradaTaller = z.infer<typeof entradaTaller>;
type Archivos = Record<string, string>;

// Los cálculos del taller pueden contener cifras. No son evidencia del kernel.
function contenidoPermitido(texto: string) {
  return (
    !texto.includes("\0") &&
    validarEntradaMemoria(texto).motivos.every(
      (m) => m === "CIFRA_SIN_RESPALDO",
    )
  );
}

function validarArchivos(archivos: Archivos) {
  const rutas = Object.keys(archivos);
  if (rutas.length > MAX_ARCHIVOS) return false;
  let total = 0;
  for (const nombre of rutas) {
    const bytes = Buffer.byteLength(archivos[nombre]);
    total += bytes;
    if (
      bytes > MAX_ARCHIVO ||
      total > MAX_ESPACIO ||
      !ruta.safeParse(nombre).success ||
      !contenidoPermitido(nombre) ||
      !contenidoPermitido(archivos[nombre]) ||
      rutas.some((otra) => otra.startsWith(`${nombre}/`))
    )
      return false;
  }
  return true;
}

const rechazo = (error: string) => ({ ok: false as const, error });

function guardar(archivos: Archivos, cambios: Archivos) {
  if (!validarArchivos({ ...archivos, ...cambios }))
    return rechazo("Revise privacidad, rutas o capacidad del taller.");
  Object.assign(archivos, cambios);
  return { ok: true as const, guardados: Object.keys(cambios) };
}

export async function operarTaller(
  archivos: Archivos,
  entrada: EntradaTaller,
  signal?: AbortSignal,
) {
  const datos = entradaTaller.safeParse(entrada);
  if (!datos.success || !validarArchivos(archivos))
    return rechazo("Entrada o archivos no válidos.");
  const {
    accion,
    ruta: nombre,
    contenido,
    comando,
    conservar = [],
  } = datos.data;
  if (accion === "listar")
    return { ok: true as const, archivos: Object.keys(archivos).sort() };
  if (accion !== "bash") {
    if (!nombre) return rechazo("Indique la ruta relativa.");
    if (accion === "guardar") {
      return contenido === undefined
        ? rechazo("Falta el contenido.")
        : guardar(archivos, { [nombre]: contenido });
    }
    if (!Object.hasOwn(archivos, nombre))
      return rechazo("Archivo inexistente.");
    if (accion === "leer")
      return { ok: true as const, contenido: archivos[nombre] };
    delete archivos[nombre];
    return { ok: true as const, eliminado: nombre };
  }
  if (!comando || !contenidoPermitido(comando))
    return rechazo("Comando ausente o con datos restringidos.");

  // Cada llamada crea un FS virtual nuevo. Sin montajes, extensiones, red ni
  // intérpretes nativos. No se copia el entorno del proceso.
  try {
    const { Bash } = await import("just-bash");
    const bash = new Bash({
      cwd: "/workspace",
      files: Object.fromEntries(
        Object.entries(archivos).map(([ruta, texto]) => [
          `/workspace/${ruta}`,
          texto,
        ]),
      ),
      commands: [
        "echo",
        "printf",
        "cat",
        "mkdir",
        "ls",
        "head",
        "tail",
        "sort",
        "uniq",
        "wc",
        "cut",
        "tr",
        "grep",
        "sed",
        "awk",
        "jq",
        "tee",
        "date",
        "true",
        "false",
      ],
      executionLimitProfile: "hardened",
      executionLimits: {
        maxExecutionTimeMs: 2000,
        maxCommandCount: 256,
        maxLoopIterations: 256,
        maxAwkIterations: 2048,
        maxSedIterations: 2048,
        maxJqIterations: 2048,
        maxWorkUnits: 100_000,
        maxCallDepth: 12,
        maxExecDepth: 8,
        maxFileSystemBytes: 512 * 1024,
        maxSourceBytes: MAX_ARCHIVO,
        maxLiveBytes: 8 * 1024 * 1024,
        maxInputBytes: 1024 * 1024,
        maxStringLength: MAX_ESPACIO,
        maxOutputSize: MAX_ARCHIVO,
        maxArrayElements: 2048,
        maxBraceExpansionResults: 512,
      },
    });
    const { exitCode, stdout, stderr } = await bash.exec(comando, { signal });
    if (exitCode !== 0 || signal?.aborted)
      return rechazo(
        `Bash terminó con código ${exitCode}. No se guardaron cambios.`,
      );
    if (!contenidoPermitido(stdout) || !contenidoPermitido(stderr))
      return rechazo("El resultado contiene datos restringidos.");
    const cambios: Archivos = {};
    for (const ruta of conservar)
      cambios[ruta] = await bash.readFile(`/workspace/${ruta}`);
    if (signal?.aborted) return rechazo("Ejecución cancelada.");
    const resultado = guardar(archivos, cambios);
    return resultado.ok
      ? { ...resultado, salida: stdout, advertencias: stderr }
      : resultado;
  } catch {
    return rechazo("Ejecución interrumpida o archivo de salida inexistente.");
  }
}
