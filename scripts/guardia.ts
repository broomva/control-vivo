#!/usr/bin/env bun
/**
 * Guardia: the checks that let people and coding agents work in this
 * repository without asking permission for every step.
 *
 * One file, three entry points:
 *   bun scripts/guardia.ts claude-pretool   opt-in Claude Code PreToolUse hook (stdin: JSON; AGENTS.md says how to wire it)
 *   bun scripts/guardia.ts pre-commit       git pre-commit hook
 *   bun scripts/guardia.ts pre-push         git pre-push hook (stdin: refs)
 *
 * Every refusal names the rule and the fix. The rules are listed in
 * AGENTS.md under "Safe autonomy"; `guardia.test.ts` replays each one.
 *
 * It reads commands as text, so it stops mistakes, not a determined
 * adversary. The locks that do not depend on it are branch protection, CI,
 * GitHub push protection and who holds the deploy and database credentials.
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
    "Deploys, merges and changes to the shared database belong to the orchestrator. Finish your PR and say what needs to run after it merges. For a database on your machine, name it in the command: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres bun run db:migrate",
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

/*
 * Shell commands are read as ONE string. A rule fires when its marker appears
 * anywhere in it: after `cd x &&`, inside `sh -c '...'`, a subshell, `xargs`
 * or a heredoc. Nothing is split into commands and no program name is looked
 * up first, because every way of splitting is also a way of hiding.
 *
 * The price: a command that only mentions a marker (a commit message, an
 * echo) is refused too. Run the two commands separately or put the text in
 * a file. Within one rule, "the flag belongs to this command" means "no
 * `;`, `&`, `|` or newline between them", so a flag after a quoted
 * separator is not seen. CI and branch protection do not have that limit.
 */

/** Text between a program and its flag: anything but a command separator. */
const T = String.raw`[^\n;&|]*?`;
/** A short-flag cluster such as `-f`, `-fd` or `-nm"msg"` holding the letter. */
const corta = (letra: string) =>
  String.raw`\s-(?!-)[A-Za-z]*${letra}[A-Za-z]*(?=\s|$|["')])`;

const HOOKS_SALTADOS = [
  /--no-verify\b/,
  new RegExp(String.raw`\bgit\b${T}\bcommit\b${T}\s-(?!-)[A-Za-z]*n`),
  // Writing the hooks path: `k=v`, `k value`, `--unset k`, `unset k`, `k --unset`.
  /core\.hookspath(?:\s*=|\s+--unset|\s+[^\s;&|)'"-])/i,
  new RegExp(
    String.raw`(?:--unset(?:-all)?|\bunset|--replace-all|--add|\bset)\b${T}core\.hookspath`,
    "i",
  ),
];

const EMPUJE = String.raw`\bgit\b${T}\bpush\b${T}`;
const EMPUJE_FORZADO = new RegExp(
  String.raw`${EMPUJE}(?:\s--force(?:-with-lease|-if-includes)?\b|\s--mirror\b|${corta("f")}|\s\+[\w./-]+)`,
);
const EMPUJE_A_MAIN = new RegExp(
  String.raw`${EMPUJE}\s(?:--all\b|(?:[^\s:]*:)?(?:refs\/heads\/)?main(?=\s|$|["')]))`,
);

const GIT = String.raw`\bgit\b${T}`;
const GIT_DESTRUCTIVO = [
  new RegExp(String.raw`${GIT}\breset\b${T}\s--hard\b`),
  new RegExp(String.raw`${GIT}\bclean\b${T}(?:\s--force\b|${corta("f")})`),
  new RegExp(
    String.raw`${GIT}\bbranch\b${T}(?:${corta("D")}|\s--delete\b${T}\s--force\b|\s--force\b${T}\s--delete\b)`,
  ),
  new RegExp(String.raw`${GIT}\bworktree\s+(?:remove|prune)\b`),
  new RegExp(String.raw`${GIT}\bstash\s+(?:drop|clear)\b`),
];
/** `git checkout .`, `git restore .`: every file in the tree. */
const GIT_TODO_EL_ARBOL = new RegExp(
  String.raw`${GIT}\b(?:checkout|restore)\b${T}\s(?:\.\/?|\*|:\/)(?=\s|$|["')])`,
);
const SOLO_INDICE = new RegExp(
  String.raw`\brestore\b.*(?:\s--staged\b|${corta("S")})`,
);
const TOCA_ARBOL = new RegExp(String.raw`(?:\s--worktree\b|${corta("W")})`);

const EN_TMP = /^\/(private\/)?tmp\/[A-Za-z0-9._-]+/;
const RM = /(?<![\w.-])rm\b([^\n;&|)]*)/g;

/** Recursive deletes whose target is wide, outside the checkout, or unnamed. */
function borradoAmplio(comando: string): boolean {
  for (const m of comando.matchAll(RM)) {
    const args = (m[1] ?? "")
      .split(/\s+/)
      .map((a) => a.replace(/["'`]/g, ""))
      .filter((a) => a !== "");
    const recursivo = args.some(
      (a) => a === "--recursive" || /^-(?!-)[A-Za-z]*[rR]/.test(a),
    );
    if (!recursivo) continue;
    const objetivos = args.filter((a) => !a.startsWith("-"));
    // `... | xargs rm -rf`: the targets are not in the command to be read.
    if (objetivos.length === 0) return true;
    for (const objetivo of objetivos) {
      if (EN_TMP.test(objetivo) && !objetivo.includes("..")) continue;
      const ancho =
        ["/", "~", ".", "./", "*", ".git"].includes(objetivo) ||
        objetivo.includes("..") ||
        objetivo.startsWith("~") ||
        objetivo.startsWith("$") ||
        objetivo.startsWith("/") ||
        objetivo.endsWith("/*") ||
        /(^|\/)\.git(\/|$)/.test(objetivo);
      if (ancho) return true;
    }
  }
  return false;
}

/** `.env`, `.env.local`, `.env*`, at any path. Not `.env.example`, not `process.env`. */
const ARCHIVO_ENV = String.raw`(?<![\w.])\.env(?!\.example)(?:\.[\w.*-]+|\*)?(?=$|[\s"';|&)>])`;
const VARIABLE_SECRETA = String.raw`\$\{?(?=[A-Za-z_])[A-Za-z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL|DATABASE_URL|POSTGRES_URL)[A-Za-z0-9_]*`;
const SECRETOS_MOSTRADOS = [
  // A program that prints file contents, then an env file on the same line.
  new RegExp(
    String.raw`\b(?:cat|less|more|head|tail|bat|grep|egrep|rg|ag|sed|awk|strings|xxd|od|nl|cut|sort|tac|open|code|vim?|nano|base64|diff|jq|tee|wc|paste|column|pbcopy)\b[^\n]*?${ARCHIVO_ENV}`,
  ),
  new RegExp(String.raw`<\s*["']?[^\s"']*${ARCHIVO_ENV}`),
  // Dumping the environment: `printenv`, and `env`, `export`, `set` with nothing after.
  /(?<![\w.-])printenv\b/,
  /(?<![\w.-])env\s*(?:$|[|>;&)'"`\n])/,
  /(?:^|[;&|(`'"\n])\s*(?:export|set|declare\s+-[A-Za-z]*[px][A-Za-z]*)\s*(?:$|[|>;&)'"`\n])/,
  // Printing a variable whose name says it holds a secret.
  new RegExp(String.raw`\b(?:echo|printf|print)\b${T}${VARIABLE_SECRETA}`),
  new RegExp(String.raw`<<<\s*["']?${VARIABLE_SECRETA}`),
];

const CLIENTE_SQL =
  /(?<![\w.-])(?:psql|clickhouse(?:-client)?|mysql|pg_restore)\b/;
const SQL_DESTRUCTIVO =
  /\bdrop\s+(?:schema|database)\s+(?!(?:if\s+exists\s+)?"?test_)|\bdrop\s+table\b|\btruncate\s+|\b(?:delete\s+from|update)\s+(?:"?\w+"?\.)?"?spine_events/i;

/** Loose on purpose: `cd scripts && rm guardia.ts` names the file without its folder. */
const NOMBRE_CONTRATO = String.raw`001_base\.sql`;
const NOMBRE_GUARDIA = String.raw`(?:\.githooks\/|\.claude\/settings\.json|guardia(?:\.test)?\.ts|instalar-hooks\.ts|\.github\/workflows\/|\.gitleaks\.toml)`;

/** True when the command writes, moves or deletes a file with that name. */
function escribePorShell(comando: string, nombre: string): boolean {
  const resto = String.raw`[^\s"';&|<>]*`;
  return [
    String.raw`>>?\s*["']?${resto}${nombre}`,
    String.raw`\b(?:tee|rm|mv|truncate|dd|patch|chmod|chown|ln|touch|install|unlink|shred)\b${T}${nombre}`,
    String.raw`\b(?:sed|perl|awk|ruby|python3?)\b${T}\s-(?!-)[A-Za-z]*i${T}${nombre}`,
    String.raw`${GIT}\b(?:rm|mv|restore|checkout|apply|am)\b${T}${nombre}`,
    String.raw`\bcp\b${T}${nombre}\S*\s*(?:$|[;&|)\n])`,
  ].some((patron) => new RegExp(patron).test(comando));
}

const DESPLIEGA =
  /(?<![\w./-])vercel\s+(?:deploy|--prod|promote|rollback|redeploy|env|link|pull|alias|domains|remove|rm)\b|(?<![\w./-])vercel\s*(?:$|[;&|)\n'"])/;
const FUSIONA = new RegExp(String.raw`\bgh\b${T}\bpr\s+merge\b`);
const MIGRA = new RegExp(
  String.raw`\b(?:bun|npm|pnpm|yarn)\b${T}\bdb:(?:migrate|seed)\b|\b(?:bun|node|npx|bunx|tsx)\b${T}scripts\/(?:migrate|seed)\.ts\b`,
);
/** A database on this machine, named in the command itself, is nobody's shared state. */
const BASE_LOCAL =
  /\bDATABASE_URL=["']?postgres(?:ql)?:\/\/[^\s"']*@(?:localhost|127\.0\.0\.1)[:/]/;

export function evaluarComando(
  comando: string,
  entorno: Entorno = process.env,
): Veredicto {
  const alguno = (patrones: RegExp[]) => patrones.some((p) => p.test(comando));

  if (/\b(curl|wget)\b[^;&]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/.test(comando)) {
    return negar("sin-ejecutar-remoto", ARREGLOS.remoto);
  }
  if (alguno(HOOKS_SALTADOS)) return negar("sin-saltar-hooks", ARREGLOS.hooks);
  if (EMPUJE_FORZADO.test(comando)) {
    return negar("sin-force-push", ARREGLOS.force);
  }
  if (EMPUJE_A_MAIN.test(comando)) {
    return negar("main-solo-por-pr", ARREGLOS.main);
  }
  if (alguno(GIT_DESTRUCTIVO)) {
    return negar("sin-destruir-trabajo", ARREGLOS.destruir);
  }
  const todo = GIT_TODO_EL_ARBOL.exec(comando)?.[0];
  if (
    todo !== undefined &&
    !(SOLO_INDICE.test(todo) && !TOCA_ARBOL.test(todo))
  ) {
    return negar("sin-destruir-trabajo", ARREGLOS.destruir);
  }
  if (borradoAmplio(comando)) {
    return negar("sin-borrado-amplio", ARREGLOS.borrado);
  }
  if (alguno(SECRETOS_MOSTRADOS)) {
    return negar("sin-mostrar-secretos", ARREGLOS.mostrar);
  }
  if (CLIENTE_SQL.test(comando) && SQL_DESTRUCTIVO.test(comando)) {
    return negar("sql-destructivo", ARREGLOS.sql);
  }
  if (escribePorShell(comando, NOMBRE_CONTRATO)) {
    return negar("contrato-base-intocable", ARREGLOS.contrato);
  }
  if (!esOrquestador(entorno)) {
    if (escribePorShell(comando, NOMBRE_GUARDIA)) {
      return negar("guardia-no-se-edita-sola", ARREGLOS.guardia);
    }
    const migraLoCompartido = MIGRA.test(comando) && !BASE_LOCAL.test(comando);
    if (DESPLIEGA.test(comando) || FUSIONA.test(comando) || migraLoCompartido) {
      return negar("despliegue-solo-orquestador", ARREGLOS.despliegue);
    }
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
      const ruta =
        herramienta === "NotebookEdit"
          ? (texto(entrada.notebook_path) ?? texto(entrada.file_path))
          : texto(entrada.file_path);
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

/**
 * Runs git and hands each line of its output to `cadaLinea` as it arrives.
 * Nothing is buffered whole, so the size of the output does not matter.
 * True when git exited 0.
 */
async function lineasDeGit(
  args: string[],
  cadaLinea: (linea: string) => void,
): Promise<boolean> {
  const proceso = Bun.spawn(["git", ...args], {
    stdout: "pipe",
    stderr: "ignore",
  });
  try {
    const decodificador = new TextDecoder();
    let resto = "";
    const lector = proceso.stdout.getReader();
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      resto += decodificador.decode(value, { stream: true });
      const lineas = resto.split("\n");
      resto = lineas.pop() ?? "";
      for (const linea of lineas) cadaLinea(linea);
    }
    resto += decodificador.decode();
    if (resto !== "") cadaLinea(resto);
    return (await proceso.exited) === 0;
  } finally {
    proceso.kill();
  }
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

/** The rule each entry point calls. Tests replace one to prove that a failing rule refuses. */
export type Reglas = {
  herramienta: typeof evaluarHerramienta;
  secretos: typeof secretosEnDiff;
  empuje: typeof evaluarEmpuje;
};

const REGLAS: Reglas = {
  herramienta: evaluarHerramienta,
  secretos: secretosEnDiff,
  empuje: evaluarEmpuje,
};

async function principal(
  modo: string | undefined,
  reglas: Reglas,
): Promise<void> {
  if (modo === "claude-pretool") {
    let carga: unknown = null;
    try {
      carga = JSON.parse(await Bun.stdin.text());
    } catch {
      rechazar(CARGA_INVALIDA);
    }
    const v = reglas.herramienta(carga, raizDelRepositorio());
    if (!v.permitido) rechazar(v);
    return;
  }

  if (modo === "pre-commit") {
    // A scan that could not read the staged changes is a failed scan, not a
    // clean one. git's output is read as a stream, line by line, so a large
    // staged change has no output buffer to overflow.
    const nombres: string[] = [];
    const listados = await lineasDeGit(
      ["diff", "--cached", "--name-only", "--diff-filter=ACMR"],
      (linea) => {
        if (linea !== "") nombres.push(linea);
      },
    );
    if (!listados) {
      rechazarCommit(
        "git could not list the staged changes, so nothing was scanned. Run `git status` and fix what it reports.",
      );
    }
    const secretos = nombres.filter(esArchivoDeSecretos);
    if (secretos.length > 0) {
      rechazarCommit(
        `Unstage ${secretos.join(", ")}: env files never enter the repository.`,
      );
    }
    // The built-in patterns run on each added line of each staged path.
    const hallados = new Map<string, Set<string>>();
    let ruta = "";
    const leidos = await lineasDeGit(
      ["diff", "--cached", "-U0", "--no-color", "--no-ext-diff"],
      (linea) => {
        if (linea.startsWith("+++ ")) {
          ruta = linea.replace(/^\+\+\+ (?:b\/)?/, "");
          return;
        }
        for (const nombre of reglas.secretos(linea)) {
          const rutas = hallados.get(nombre) ?? new Set<string>();
          rutas.add(ruta);
          hallados.set(nombre, rutas);
        }
      },
    );
    if (!leidos) {
      rechazarCommit(
        "git could not read the staged changes, so nothing was scanned. Run `git status` and fix what it reports.",
      );
    }
    if (hallados.size > 0) {
      const detalle = [...hallados]
        .map(([nombre, rutas]) => `${nombre} (${[...rutas].join(", ")})`)
        .join("; ");
      rechazarCommit(
        `The staged changes look like they contain: ${detalle}. Remove the value and read it from process.env.`,
      );
    }
    // Finding the program and running it are two questions: once it is found,
    // any failure to run it is a failed scan.
    const gitleaks = Bun.which("gitleaks");
    if (gitleaks === null) {
      console.error(
        "guardia: gitleaks is not installed; only the built-in patterns ran. CI runs the full scan.",
      );
      return;
    }
    const escaneo = spawnSync(
      gitleaks,
      ["git", "--pre-commit", "--staged", "--redact", "--no-banner", "."],
      { stdio: "inherit" },
    );
    if (escaneo.error !== undefined || escaneo.status !== 0) {
      rechazarCommit(
        "gitleaks found a secret in the staged changes or could not finish. Remove the secret; in tests, build keys with llaveDePrueba() instead of a literal.",
      );
    }
    return;
  }

  if (modo === "pre-push") {
    const v = reglas.empuje(await Bun.stdin.text());
    if (!v.permitido) rechazar(v);
    return;
  }

  console.error("usage: guardia.ts claude-pretool | pre-commit | pre-push");
  process.exit(64);
}

/**
 * Runs one entry point and exits. An exception anywhere refuses with exit 2
 * and a message: exit 1 with nothing printed would let a Claude Code call
 * through, and would leave a person at a commit or push with no reason.
 */
export async function ejecutarEntrada(
  modo: string | undefined,
  reglas: Partial<Reglas> = {},
): Promise<never> {
  try {
    await principal(modo, { ...REGLAS, ...reglas });
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error);
    console.error(
      `guardia [error-interno]: blocked, the check failed before it could decide (${detalle}).\nFix: Report it to the orchestrator with this message; do not work around the check.`,
    );
    process.exit(2);
  }
  process.exit(0);
}

if (import.meta.main) {
  await ejecutarEntrada(process.argv[2]);
}
