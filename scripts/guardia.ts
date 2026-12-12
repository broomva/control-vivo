#!/usr/bin/env bun
/**
 * Guardia: the checks that let people and coding agents work in this
 * repository without asking permission for every step.
 *
 * One file, three entry points:
 *   bun scripts/guardia.ts claude-pretool   Claude Code PreToolUse hook (stdin: JSON)
 *   bun scripts/guardia.ts pre-commit       git pre-commit hook
 *   bun scripts/guardia.ts pre-push         git pre-push hook (stdin: refs)
 *
 * Every refusal names the rule and the fix. The rules are listed in
 * AGENTS.md under "Safe autonomy"; `guardia.test.ts` replays each one.
 *
 * It reads commands as text, so it stops mistakes, not a determined
 * adversary. The locks that do not depend on it are branch protection, CI
 * and who holds the deploy and database credentials.
 */
import { spawnSync } from "node:child_process";
import { basename, isAbsolute, relative, resolve } from "node:path";

export type Veredicto =
  | { permitido: true }
  | { permitido: false; regla: string; arreglo: string };

/** Environment variables, as a plain record so tests can pass their own. */
export type Entorno = Record<string, string | undefined>;

const PERMITIDO: Veredicto = { permitido: true };

function negar(regla: string, arreglo: string): Veredicto {
  return { permitido: false, regla, arreglo };
}

const ARREGLOS = {
  hooks:
    "Hooks are not skipped or re-pointed. Fix what the hook reports; if it is a false positive, say so in your PR.",
  force:
    "No force push. Add a new commit, or merge main into your branch, and push normally.",
  main: "main only moves through a pull request with green CI. Push your branch and open a PR to main.",
  destruir:
    "This discards work that may not be yours. Commit or stash what you have, name the files you want to undo, and leave other checkouts alone.",
  remoto:
    "Do not pipe a download into a shell. Add the dependency with `bun add` or ask the orchestrator.",
  mostrar:
    "This would print secret values into the transcript. Use the variable from process.env inside code; list names with `cut -d= -f1 .env.example`.",
  leer: "Do not open env files: their values would land in the transcript. Read `.env.example` for the variable names; code reads values from process.env.",
  escribir:
    "Do not write env files. Name the variable in `.env.example` and in your PR; the orchestrator sets the value in Vercel and in the shared `.env.local`.",
  sql: "The shared database is not altered from a shell. Write a numbered migration; test in a throwaway schema with prepararBaseDePrueba(). spine_events is append-only.",
  guardia:
    "A gate is not edited by the agent it gates. Describe the change you need in your PR or to the orchestrator.",
  contrato:
    "001_base.sql is the contract between lanes. Add a new numbered migration in your lane's range instead.",
  despliegue:
    "Deploys, merges and changes to the shared database belong to the orchestrator. Finish your PR and say what needs to run after it merges.",
  borrado:
    "Recursive delete of a wide or outside target. Delete only named paths inside your checkout or under /tmp.",
};

/**
 * The orchestrator session sets CONTROL_VIVO_ORQUESTADOR=1. It marks a role,
 * it is not a lock.
 */
function esOrquestador(entorno: Entorno): boolean {
  return entorno.CONTROL_VIVO_ORQUESTADOR === "1";
}

/** Files that hold secrets. `.env.example` holds names only. */
export function esArchivoDeSecretos(ruta: string): boolean {
  const nombre = basename(ruta.replace(/["']/g, ""));
  if (nombre === ".env.example") return false;
  return /^\.env(\..+)?$/.test(nombre);
}

/** The gates themselves. */
const RUTAS_DE_GUARDIA =
  /(^|\/)(\.githooks\/|\.claude\/settings\.json$|scripts\/guardia(\.test)?\.ts$|scripts\/instalar-hooks\.ts$|\.github\/workflows\/|\.gitleaks\.toml$)/;
/** The schema every lane builds on. Closed to everyone. */
const CONTRATO_BASE = /(^|\/)packages\/kernel\/migrations\/001_base\.sql$/;

function rutaRelativa(ruta: string, raiz: string): string {
  const absoluta = isAbsolute(ruta) ? ruta : resolve(raiz, ruta);
  return relative(raiz, absoluta).split("\\").join("/");
}

export function evaluarLectura(ruta: string): Veredicto {
  return esArchivoDeSecretos(ruta)
    ? negar("sin-leer-secretos", ARREGLOS.leer)
    : PERMITIDO;
}

export function evaluarEscritura(
  ruta: string,
  raiz: string,
  entorno: Entorno = process.env,
): Veredicto {
  if (esArchivoDeSecretos(ruta)) {
    return negar("sin-escribir-secretos", ARREGLOS.escribir);
  }
  const rel = rutaRelativa(ruta, raiz);
  if (CONTRATO_BASE.test(rel)) {
    return negar("contrato-base-intocable", ARREGLOS.contrato);
  }
  if (!esOrquestador(entorno) && RUTAS_DE_GUARDIA.test(rel)) {
    return negar("guardia-no-se-edita-sola", ARREGLOS.guardia);
  }
  return PERMITIDO;
}

/** Splits a command line into simple commands. */
function segmentos(comando: string): string[] {
  return comando
    .split(/&&|\|\||[;|\n]|\$\(|`/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Shell-like words of one simple command; quotes group, they are not kept. */
export function palabras(segmento: string): string[] {
  const salida: string[] = [];
  const patron = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g;
  for (const m of segmento.matchAll(patron)) {
    salida.push(m[1] ?? m[2] ?? m[3] ?? "");
  }
  return salida;
}

const PREFIJOS = new Set(["sudo", "env", "command", "exec", "time", "nohup"]);

/** Drops `sudo`, `env`, `command` and leading VAR=value assignments. */
function sinPrefijos(tokens: string[]): string[] {
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i] ?? "";
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t) || PREFIJOS.has(t)) i++;
    else break;
  }
  return tokens.slice(i);
}

/** True when a short-flag cluster such as `-nm` or `-fd` contains the letter. */
function tieneBanderaCorta(args: string[], letra: string): boolean {
  return args.some((a) => /^-[A-Za-z]+$/.test(a) && a.includes(letra));
}

function esRutaDeGuardia(arg: string): boolean {
  return RUTAS_DE_GUARDIA.test(arg.replace(/^\.\//, ""));
}

function evaluarGit(tokens: string[], entorno: Entorno): Veredicto {
  // Global options come before the subcommand: git -C dir -c k=v push ...
  let i = 1;
  while (i < tokens.length) {
    const t = tokens[i] ?? "";
    if (t === "-c") {
      if (/^core\.hookspath\b/i.test(tokens[i + 1] ?? "")) {
        return negar("sin-saltar-hooks", ARREGLOS.hooks);
      }
      i += 2;
    } else if (t === "-C" || t === "--git-dir" || t === "--work-tree") {
      i += 2;
    } else if (t.startsWith("-")) {
      i += 1;
    } else {
      break;
    }
  }
  const sub = tokens[i] ?? "";
  const args = tokens.slice(i + 1);
  const tiene = (...banderas: string[]) =>
    args.some((a) => banderas.some((b) => a === b || a.startsWith(`${b}=`)));
  const rutas = args.filter((a) => !a.startsWith("-"));

  if (tiene("--no-verify")) return negar("sin-saltar-hooks", ARREGLOS.hooks);

  switch (sub) {
    case "commit":
      if (tieneBanderaCorta(args, "n")) {
        return negar("sin-saltar-hooks", ARREGLOS.hooks);
      }
      break;
    case "config": {
      const idx = args.findIndex((a) => /^core\.hookspath$/i.test(a));
      const lee = tiene("--get", "--get-all", "--show-origin", "--list");
      const escribe =
        idx >= 0 &&
        !lee &&
        (args[idx + 1] !== undefined || tiene("--unset", "--unset-all"));
      if (escribe) return negar("sin-saltar-hooks", ARREGLOS.hooks);
      break;
    }
    case "push": {
      const fuerza =
        tiene(
          "--force",
          "--force-with-lease",
          "--force-if-includes",
          "--mirror",
        ) ||
        tieneBanderaCorta(args, "f") ||
        rutas.some((r) => r.startsWith("+"));
      if (fuerza) return negar("sin-force-push", ARREGLOS.force);
      // rutas[0] is the remote; the rest are refspecs `src:dst` or `name`.
      const destinos = rutas
        .slice(1)
        .map((r) => (r.includes(":") ? (r.split(":").pop() ?? "") : r))
        .map((d) => d.replace(/^refs\/heads\//, ""));
      if (destinos.includes("main") || tiene("--all")) {
        return negar("main-solo-por-pr", ARREGLOS.main);
      }
      break;
    }
    case "reset":
      if (tiene("--hard")) {
        return negar("sin-destruir-trabajo", ARREGLOS.destruir);
      }
      break;
    case "clean":
      if (tiene("--force") || tieneBanderaCorta(args, "f")) {
        return negar("sin-destruir-trabajo", ARREGLOS.destruir);
      }
      break;
    case "checkout":
    case "restore": {
      const soloIndice =
        sub === "restore" && tiene("--staged") && !tiene("--worktree");
      if (soloIndice) break;
      if (rutas.some((r) => [".", "./", "*", ":/"].includes(r))) {
        return negar("sin-destruir-trabajo", ARREGLOS.destruir);
      }
      if (rutas.some((r) => CONTRATO_BASE.test(r))) {
        return negar("contrato-base-intocable", ARREGLOS.contrato);
      }
      if (!esOrquestador(entorno) && rutas.some(esRutaDeGuardia)) {
        return negar("guardia-no-se-edita-sola", ARREGLOS.guardia);
      }
      break;
    }
    case "branch":
      if (
        tieneBanderaCorta(args, "D") ||
        (tiene("--delete") && tiene("--force"))
      ) {
        return negar("sin-destruir-trabajo", ARREGLOS.destruir);
      }
      break;
    case "worktree":
      if (args[0] === "remove" || args[0] === "prune") {
        return negar("sin-destruir-trabajo", ARREGLOS.destruir);
      }
      break;
    case "stash":
      if (args[0] === "drop" || args[0] === "clear") {
        return negar("sin-destruir-trabajo", ARREGLOS.destruir);
      }
      break;
  }
  return PERMITIDO;
}

const EN_TMP = /^\/(private\/)?tmp\/[^/]+/;

/** Recursive deletes whose target is wide, outside the checkout, or the repository itself. */
function evaluarRm(tokens: string[]): Veredicto {
  const args = tokens.slice(1);
  const recursivo =
    args.includes("--recursive") ||
    args.some((a) => /^-[A-Za-z]+$/.test(a) && /[rR]/.test(a));
  if (!recursivo) return PERMITIDO;
  for (const objetivo of args.filter((a) => !a.startsWith("-"))) {
    const dentroDeTmp = EN_TMP.test(objetivo) && !objetivo.includes("..");
    if (dentroDeTmp) continue;
    const ancho =
      ["/", "~", ".", "./", "*", ".git"].includes(objetivo) ||
      objetivo.includes("..") ||
      objetivo.startsWith("~") ||
      objetivo.startsWith("$") ||
      objetivo.startsWith("/") ||
      objetivo.endsWith("/*") ||
      /(^|\/)\.git(\/|$)/.test(objetivo);
    if (ancho) return negar("sin-borrado-amplio", ARREGLOS.borrado);
  }
  return PERMITIDO;
}

const MUESTRA_ARCHIVOS = new Set(
  "cat less more head tail bat grep egrep rg ag sed awk strings xxd od nl cut sort tac open code vim vi nano base64 diff jq tee wc".split(
    " ",
  ),
);
const ESCRIBE_ARCHIVOS = new Set(
  "tee sed mv cp rm chmod truncate dd install ln touch patch".split(" "),
);
const CLIENTES_SQL = new Set(
  "psql clickhouse clickhouse-client mysql".split(" "),
);
const SQL_DESTRUCTIVO =
  /\b(drop\s+(schema|database)\s+(?!(if\s+exists\s+)?"?test_)|drop\s+table\b|truncate\s+|(delete\s+from|update)\s+("?\w+"?\.)?"?spine_events)/i;
const VARIABLE_SECRETA =
  /\$\{?[A-Za-z_]*(KEY|SECRET|TOKEN|PASSWORD|PASSWD|DATABASE_URL|POSTGRES_URL)[A-Za-z_]*\}?/;

function evaluarSegmento(segmento: string, entorno: Entorno): Veredicto {
  const tokens = sinPrefijos(palabras(segmento));
  const programa = basename(tokens[0] ?? "");
  const args = tokens.slice(1);
  if (programa === "") return PERMITIDO;

  if (programa === "git") {
    const v = evaluarGit(tokens, entorno);
    if (!v.permitido) return v;
  }
  if (programa === "rm") {
    const v = evaluarRm(tokens);
    if (!v.permitido) return v;
  }

  // Secrets: showing an env file, dumping the environment, echoing a secret variable.
  if (MUESTRA_ARCHIVOS.has(programa) && args.some(esArchivoDeSecretos)) {
    return negar("sin-mostrar-secretos", ARREGLOS.mostrar);
  }
  if (programa === "printenv" || (programa === "export" && args.length === 0)) {
    return negar("sin-mostrar-secretos", ARREGLOS.mostrar);
  }
  if (
    (programa === "echo" || programa === "printf") &&
    VARIABLE_SECRETA.test(segmento)
  ) {
    return negar("sin-mostrar-secretos", ARREGLOS.mostrar);
  }

  if (CLIENTES_SQL.has(programa) && SQL_DESTRUCTIVO.test(segmento)) {
    return negar("sql-destructivo", ARREGLOS.sql);
  }

  // Writes through the shell to the base schema (closed to everyone) and to the gates.
  const partes = segmento.split(/>>?/);
  const redirige = partes.length > 1;
  if (ESCRIBE_ARCHIVOS.has(programa) || redirige) {
    const destinos = [
      ...args,
      ...partes.slice(1).map((d) => palabras(d)[0] ?? ""),
    ];
    if (destinos.some((d) => CONTRATO_BASE.test(d))) {
      return negar("contrato-base-intocable", ARREGLOS.contrato);
    }
    if (!esOrquestador(entorno) && destinos.some(esRutaDeGuardia)) {
      return negar("guardia-no-se-edita-sola", ARREGLOS.guardia);
    }
  }

  if (!esOrquestador(entorno)) {
    const ejecutable = ["bunx", "npx", "pnpx"].includes(programa)
      ? basename(args[0] ?? "")
      : programa;
    const migra =
      ["bun", "npm", "pnpm", "node"].includes(programa) &&
      args.some(
        (a) =>
          /^db:(migrate|seed)$/.test(a) ||
          /(^|\/)packages\/kernel\/scripts\/(migrate|seed)\.ts$/.test(a),
      );
    const fusiona =
      programa === "gh" && args[0] === "pr" && args[1] === "merge";
    if (ejecutable === "vercel" || migra || fusiona) {
      return negar("despliegue-solo-orquestador", ARREGLOS.despliegue);
    }
  }
  return PERMITIDO;
}

export function evaluarComando(
  comando: string,
  entorno: Entorno = process.env,
): Veredicto {
  if (/\b(curl|wget)\b[^;&]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/.test(comando)) {
    return negar("sin-ejecutar-remoto", ARREGLOS.remoto);
  }
  if (/(^|[;&|]\s*)env\s*($|[|>;&])/.test(comando)) {
    return negar("sin-mostrar-secretos", ARREGLOS.mostrar);
  }
  for (const segmento of segmentos(comando)) {
    const v = evaluarSegmento(segmento, entorno);
    if (!v.permitido) return v;
  }
  return PERMITIDO;
}

/** Patterns for the commit scan; they run whether or not gitleaks is installed. */
const PATRONES_DE_SECRETO: { nombre: string; patron: RegExp }[] = [
  { nombre: "clave de Anthropic", patron: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  {
    nombre: "URL de base de datos con contraseña",
    patron:
      /postgres(ql)?:\/\/[^:\s/]+:[^@\s]+@(?!localhost|127\.0\.0\.1|postgres[:/])/,
  },
  { nombre: "llave privada", patron: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { nombre: "token de GitHub", patron: /gh[pousr]_[A-Za-z0-9]{30,}/ },
  { nombre: "token de GitHub", patron: /github_pat_[A-Za-z0-9_]{30,}/ },
  { nombre: "llave de AWS", patron: /AKIA[0-9A-Z]{16}/ },
  { nombre: "token de Slack", patron: /xox[abp]-[A-Za-z0-9-]{10,}/ },
];

/** Returns the names of the secret kinds found in added lines of a diff. */
export function secretosEnDiff(diff: string): string[] {
  const hallados = new Set<string>();
  for (const linea of diff.split("\n")) {
    if (!linea.startsWith("+") || linea.startsWith("+++")) continue;
    for (const { nombre, patron } of PATRONES_DE_SECRETO) {
      if (patron.test(linea)) hallados.add(nombre);
    }
  }
  return [...hallados];
}

/** One pre-push line: `<local ref> <local sha> <remote ref> <remote sha>`. */
export function evaluarEmpuje(lineas: string): Veredicto {
  for (const linea of lineas.split("\n")) {
    const [, , refRemota] = linea.trim().split(/\s+/);
    if (refRemota === "refs/heads/main") {
      return negar("main-solo-por-pr", ARREGLOS.main);
    }
  }
  return PERMITIDO;
}

type Negado = Extract<Veredicto, { permitido: false }>;

const CARGA_INVALIDA: Negado = {
  permitido: false,
  regla: "carga-invalida",
  arreglo:
    "The hook payload is missing the field this tool needs, so the call is refused. Tell the orchestrator.",
};

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() !== "" ? valor : null;
}

/**
 * Decides one Claude Code tool call. Tools the hook does not know pass; a
 * known tool with a malformed payload is refused.
 */
export function evaluarHerramienta(
  carga: unknown,
  raiz: string,
  entorno: Entorno = process.env,
): Veredicto {
  if (typeof carga !== "object" || carga === null) return CARGA_INVALIDA;
  const { tool_name: herramienta, tool_input: cruda } = carga as {
    tool_name?: unknown;
    tool_input?: unknown;
  };
  if (typeof herramienta !== "string") return CARGA_INVALIDA;
  const entrada = (
    typeof cruda === "object" && cruda !== null ? cruda : {}
  ) as Record<string, unknown>;

  switch (herramienta) {
    case "Bash": {
      const comando = texto(entrada.command);
      return comando === null
        ? CARGA_INVALIDA
        : evaluarComando(comando, entorno);
    }
    case "Read": {
      const ruta = texto(entrada.file_path);
      return ruta === null ? CARGA_INVALIDA : evaluarLectura(ruta);
    }
    case "Grep": {
      // A content search aimed at an env file would print it.
      const objetivos = [entrada.path, entrada.glob].filter(
        (v): v is string => typeof v === "string",
      );
      const apunta = objetivos.some(
        (o) => esArchivoDeSecretos(o) || /(^|[/*{,])\.env(?!\.example)/.test(o),
      );
      return apunta ? negar("sin-leer-secretos", ARREGLOS.leer) : PERMITIDO;
    }
    case "Edit":
    case "Write":
    case "MultiEdit":
    case "NotebookEdit": {
      const ruta = texto(entrada.file_path) ?? texto(entrada.notebook_path);
      return ruta === null
        ? CARGA_INVALIDA
        : evaluarEscritura(ruta, raiz, entorno);
    }
    default:
      return PERMITIDO;
  }
}

function git(args: string[]): { ok: boolean; salida: string } {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return { ok: r.status === 0, salida: r.stdout ?? "" };
}

function raizDelRepositorio(): string {
  const r = git(["rev-parse", "--show-toplevel"]);
  return r.ok
    ? r.salida.trim()
    : (process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
}

function rechazar(v: Negado): never {
  console.error(`guardia [${v.regla}]: blocked.\nFix: ${v.arreglo}`);
  process.exit(2);
}

function rechazarCommit(arreglo: string): never {
  rechazar({ permitido: false, regla: "sin-commitear-secretos", arreglo });
}

async function principal(modo: string | undefined): Promise<void> {
  if (modo === "claude-pretool") {
    let carga: unknown = null;
    try {
      carga = JSON.parse(await Bun.stdin.text());
    } catch {
      rechazar(CARGA_INVALIDA);
    }
    const v = evaluarHerramienta(carga, raizDelRepositorio());
    if (!v.permitido) rechazar(v);
    return;
  }

  if (modo === "pre-commit") {
    // A scan that could not read the staged changes is a failed scan, not a clean one.
    const nombres = git([
      "diff",
      "--cached",
      "--name-only",
      "--diff-filter=ACMR",
    ]);
    const diff = git(["diff", "--cached", "-U0"]);
    if (!nombres.ok || !diff.ok) {
      rechazarCommit(
        "git could not list the staged changes, so nothing was scanned. Run `git status` and fix what it reports.",
      );
    }
    const secretos = nombres.salida
      .split("\n")
      .filter((n) => n !== "" && esArchivoDeSecretos(n));
    if (secretos.length > 0) {
      rechazarCommit(
        `Unstage ${secretos.join(", ")}: env files never enter the repository.`,
      );
    }
    const hallados = secretosEnDiff(diff.salida);
    if (hallados.length > 0) {
      rechazarCommit(
        `The staged changes look like they contain: ${hallados.join(", ")}. Remove the value and read it from process.env.`,
      );
    }
    const gitleaks = spawnSync(
      "gitleaks",
      ["git", "--pre-commit", "--staged", "--redact", "--no-banner", "."],
      { stdio: "inherit" },
    );
    const fallo = gitleaks.error as NodeJS.ErrnoException | undefined;
    if (fallo?.code === "ENOENT") {
      console.error(
        "guardia: gitleaks is not installed; only the built-in patterns ran. CI runs the full scan.",
      );
    } else if (fallo !== undefined || gitleaks.status !== 0) {
      rechazarCommit(
        "gitleaks found a secret in the staged changes or could not finish. Remove the secret; in tests, build keys with llaveDePrueba() instead of a literal.",
      );
    }
    return;
  }

  if (modo === "pre-push") {
    const v = evaluarEmpuje(await Bun.stdin.text());
    if (!v.permitido) rechazar(v);
    return;
  }

  console.error("usage: guardia.ts claude-pretool | pre-commit | pre-push");
  process.exit(64);
}

if (import.meta.main) {
  await principal(process.argv[2]);
}
