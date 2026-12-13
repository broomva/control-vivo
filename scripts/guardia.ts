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
import { readFileSync, realpathSync } from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";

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

/**
 * The gates themselves: ONE set, read by the editor check and by the shell
 * check. Each entry is a normalised path; a path equal to an entry or inside
 * it is protected, in any spelling (see `normalizarRuta`).
 */
export const RUTAS_PROTEGIDAS = [
  ".githooks",
  ".github/workflows",
  ".claude/settings.json",
  ".claude/settings.local.json",
  ".gitleaks.toml",
  "scripts/guardia.ts",
  "scripts/guardia.test.ts",
  "scripts/instalar-hooks.ts",
  "turbo.json",
] as const;
/** The schema every lane builds on. Closed to everyone, under its own rule. */
export const CONTRATO_BASE = "packages/kernel/migrations/001_base.sql";

/**
 * One spelling per path: quotes removed, `.` segments and repeated or
 * trailing slashes dropped. `./.githooks/`, `".githooks"` and `.githooks`
 * are the same path. In a relative path a `..` also cancels the folder
 * before it, so `scripts/datos/../guardia.ts` is `scripts/guardia.ts`; a
 * `..` with nothing before it to cancel stays as written. An absolute path
 * keeps its `..`: `dentroDeRaiz` reads it both lexically and physically.
 */
export function normalizarRuta(ruta: string): string {
  const limpia = ruta.replace(/["']/g, "").split("\\").join("/");
  const absoluta = limpia.startsWith("/");
  const partes = limpia.split("/").filter((p) => p !== "" && p !== ".");
  if (absoluta) return `/${partes.join("/")}`;
  const pila: string[] = [];
  for (const parte of partes) {
    if (parte === ".." && pila.length > 0 && pila.at(-1) !== "..") pila.pop();
    else pila.push(parte);
  }
  const unida = pila.join("/");
  return unida === "" ? "." : unida;
}

/**
 * True when `ruta` is `entrada`, is inside it, or names its tail as seen
 * from inside one of its folders (`cd scripts && rm guardia.ts`).
 */
function tocaEntrada(ruta: string, entrada: string): boolean {
  const t = normalizarRuta(ruta)
    .split("/")
    .filter((p) => p !== "");
  const e = entrada.split("/");
  const empiezaEn = (i: number, de: string[]) =>
    i + de.length <= t.length && de.every((s, j) => t[i + j] === s);
  for (let i = 0; i < t.length; i += 1) if (empiezaEn(i, e)) return true;
  for (let k = 1; k < e.length; k += 1)
    if (empiezaEn(0, e.slice(k))) return true;
  return false;
}

export function esRutaProtegida(ruta: string): boolean {
  return RUTAS_PROTEGIDAS.some((entrada) => tocaEntrada(ruta, entrada));
}

function esContratoBase(ruta: string): boolean {
  return tocaEntrada(ruta, CONTRATO_BASE);
}

/**
 * The path as the file system walks it: each existing step through its
 * symlinks, so `..` after a link climbs from the link's target. Steps that
 * do not exist are joined as written.
 */
function rutaFisica(absoluta: string): string {
  let actual = "/";
  for (const paso of absoluta.split("/").filter((p) => p !== "")) {
    if (paso === "..") {
      actual = dirname(actual);
      continue;
    }
    const siguiente = join(actual, paso);
    try {
      actual = realpathSync(siguiente);
    } catch {
      actual = siguiente;
    }
  }
  return actual;
}

/**
 * Where an absolute path sits inside the checkout at `raiz`, or null when it
 * is outside. Both the written and the physical spelling of each side are
 * compared, and inside under any pairing counts as inside, so `/tmp` against
 * `/private/tmp` or a symlinked folder does not move a path out.
 */
function dentroDeRaiz(absoluta: string, raiz: string): string | null {
  const rutas = [resolve(absoluta), rutaFisica(absoluta)];
  const raices = [resolve(raiz), rutaFisica(resolve(raiz))];
  for (const r of raices) {
    for (const a of rutas) {
      const rel = relative(r, a);
      if (rel === "") return ".";
      if (rel !== ".." && !rel.startsWith("../") && !isAbsolute(rel))
        return rel;
    }
  }
  return null;
}

/**
 * Wraps a rule on repository paths for one checkout. An absolute path is
 * judged by where it sits in `raiz` and is not this repository's when it is
 * outside it; a relative word keeps the tail match. With no root known, every
 * word keeps the tail match: unknown is closed.
 */
function enLaRaiz(
  toca: (ruta: string) => boolean,
  raiz: string | undefined,
): (ruta: string) => boolean {
  return (ruta) => {
    const normal = normalizarRuta(ruta);
    if (raiz === undefined || !normal.startsWith("/")) return toca(normal);
    const rel = dentroDeRaiz(normal, raiz);
    return rel !== null && toca(rel);
  };
}

/** Equal to `entrada` or inside it: the editor's test, with no tail match. */
function igualODentro(rel: string, entrada: string): boolean {
  return rel === entrada || rel.startsWith(`${entrada}/`);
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
  // The editor names one file by its full path, so its test is exact: equal
  // to an entry or inside it, within the checkout. Kept unresolved here:
  // `dentroDeRaiz` reads its `..` both ways.
  const normal = normalizarRuta(ruta);
  const absoluta = normal.startsWith("/") ? normal : `${raiz}/${normal}`;
  const rel = dentroDeRaiz(absoluta, raiz);
  if (rel === null) return PERMITIDO;
  if (igualODentro(rel, CONTRATO_BASE)) {
    return negar("contrato-base-intocable", ARREGLOS.contrato);
  }
  const protegida = RUTAS_PROTEGIDAS.some((e) => igualODentro(rel, e));
  if (!esOrquestador(entorno) && protegida) {
    return negar("guardia-no-se-edita-sola", ARREGLOS.guardia);
  }
  return PERMITIDO;
}

/*
 * Shell commands are read as ONE string, in two forms: as written, and
 * through `normalizarComando` (quotes removed, every path-like word in one
 * spelling). Every rule sees both forms and refuses if either matches, so a
 * quoted value or a trailing slash is not a new way around a rule.
 *
 * Within each form the string is not split into commands. A rule fires when its marker appears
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
  /core\.hookspath(?:\s*=|\s+--unset|\s+[^\s;&|)'"-]|\s+(?:""|''))/i,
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

/*
 * Every list that AGENTS.md names is exported, one alternative per entry,
 * and the matcher is built from it. `scripts/guardia.test.ts` types each
 * list again, pins its length and has one row per alternative, so deleting
 * any alternative turns the suite red.
 */
const GIT = String.raw`\bgit\b${T}`;
/** Destructive git, by the name AGENTS.md gives each form. */
export const GIT_DESTRUCTIVO: readonly (readonly [string, RegExp])[] = [
  ["reset --hard", new RegExp(String.raw`${GIT}\breset\b${T}\s--hard\b`)],
  ["clean -f", new RegExp(String.raw`${GIT}\bclean\b${T}${corta("f")}`)],
  ["clean --force", new RegExp(String.raw`${GIT}\bclean\b${T}\s--force\b`)],
  ["branch -D", new RegExp(String.raw`${GIT}\bbranch\b${T}${corta("D")}`)],
  [
    "branch --delete --force",
    new RegExp(
      String.raw`${GIT}\bbranch\b${T}(?:\s--delete\b${T}\s--force\b|\s--force\b${T}\s--delete\b)`,
    ),
  ],
  ["worktree remove", new RegExp(String.raw`${GIT}\bworktree\s+remove\b`)],
  ["worktree prune", new RegExp(String.raw`${GIT}\bworktree\s+prune\b`)],
  ["stash drop", new RegExp(String.raw`${GIT}\bstash\s+drop\b`)],
  ["stash clear", new RegExp(String.raw`${GIT}\bstash\s+clear\b`)],
];
/** `git checkout .`, `git restore .`: every file in the tree. */
export const GIT_SOBRE_TODO_EL_ARBOL = ["checkout", "restore"] as const;
const GIT_TODO_EL_ARBOL = new RegExp(
  String.raw`${GIT}\b(?:${GIT_SOBRE_TODO_EL_ARBOL.join("|")})\b${T}\s(?:\.\/?|\*|:\/)(?=\s|$|["')])`,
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

/** `clickhouse` also matches `clickhouse-client`. */
export const CLIENTES_SQL = [
  "psql",
  "clickhouse",
  "mysql",
  "pg_restore",
] as const;
const CLIENTE_SQL = new RegExp(
  String.raw`(?<![\w.-])(?:${CLIENTES_SQL.join("|")})\b`,
);
const SALVO_TEST = String.raw`(?!(?:if\s+exists\s+)?"?test_)`;
const EN_SPINE = String.raw`(?:"?\w+"?\.)?"?spine_events`;
/** Destructive SQL statements, by the name AGENTS.md gives each. */
export const SENTENCIAS_SQL: readonly (readonly [string, string])[] = [
  ["DROP SCHEMA", String.raw`\bdrop\s+schema\s+${SALVO_TEST}`],
  ["DROP DATABASE", String.raw`\bdrop\s+database\s+${SALVO_TEST}`],
  ["DROP TABLE", String.raw`\bdrop\s+table\b`],
  ["TRUNCATE", String.raw`\btruncate\s+`],
  ["DELETE spine_events", String.raw`\bdelete\s+from\s+${EN_SPINE}`],
  ["UPDATE spine_events", String.raw`\bupdate\s+${EN_SPINE}`],
];
const SQL_DESTRUCTIVO = new RegExp(
  SENTENCIAS_SQL.map(([, fuente]) => fuente).join("|"),
  "i",
);

/** A word of a command, up to a separator, a redirection or a bracket. */
const PALABRA = /[^\s;&|<>()`]+/g;

/**
 * The one normalisation step: quotes removed, so `"+feat/x"` and `+feat/x`
 * are the same word, and every path-like word (one holding a `/` or starting
 * with `.`) in the spelling of `normalizarRuta`. URLs are left alone.
 */
export function normalizarComando(comando: string): string {
  return comando
    .replace(/["']/g, "")
    .replace(PALABRA, (palabra) =>
      !palabra.includes("://") &&
      (palabra.includes("/") || palabra.startsWith("."))
        ? normalizarRuta(palabra)
        : palabra,
    );
}

function palabras(texto: string): string[] {
  return texto.match(PALABRA) ?? [];
}

/** True when the command writes, moves or deletes a path that `protege` covers. */
function escribePorShell(
  comando: string,
  protege: (ruta: string) => boolean,
): boolean {
  const alguna = (args: string[]) =>
    args.some(
      (a) => !a.startsWith("-") && protege(a.replace(/^[A-Za-z]+=/, "")),
    );
  for (const m of comando.matchAll(/>>?\s*([^\s;&|<>()`]+)/g)) {
    if (protege(m[1] ?? "")) return true;
  }
  const verbos: [RegExp, (args: string[]) => boolean][] = [
    [
      /(?<![\w.-])(?:tee|rm|rmdir|mv|truncate|dd|patch|chmod|chown|ln|touch|install|unlink|shred)\b([^\n;&|]*)/g,
      alguna,
    ],
    [
      /(?<![\w.-])(?:sed|perl|awk|ruby|python3?)\b([^\n;&|]*)/g,
      (args) => args.some((a) => /^-(?!-)[A-Za-z]*i/.test(a)) && alguna(args),
    ],
    [
      // The verb is the first word. `git restore --staged` (or `-S`) without
      // `--worktree` (or `-W`) only unstages: the working tree is untouched.
      /\bgit\b[^\n;&|]*?\b((?:rm|mv|restore|checkout|apply|am)\b[^\n;&|]*)/g,
      ([verbo, ...args]) => {
        const indice = args.some(
          (a) => a === "--staged" || /^-(?!-)[A-Za-z]*S/.test(a),
        );
        const arbol = args.some(
          (a) => a === "--worktree" || /^-(?!-)[A-Za-z]*W/.test(a),
        );
        if (verbo === "restore" && indice && !arbol) return false;
        return alguna(args);
      },
    ],
    [
      // cp writes only its last argument.
      /(?<![\w.-])cp\b([^\n;&|]*)/g,
      (args) => {
        const objetivos = args.filter((a) => !a.startsWith("-"));
        const destino = objetivos.at(-1);
        return (
          objetivos.length >= 2 && destino !== undefined && protege(destino)
        );
      },
    ],
  ];
  for (const [patron, decide] of verbos) {
    for (const m of comando.matchAll(patron)) {
      if (decide(palabras(m[1] ?? ""))) return true;
    }
  }
  return false;
}

/** Written directly after `vercel`; `--prod` is refused anywhere in the command. */
export const SUBORDENES_VERCEL = [
  "deploy",
  "promote",
  "rollback",
  "redeploy",
  "env",
  "link",
  "pull",
  "alias",
  "domains",
  "remove",
  "rm",
] as const;
const VERCEL = String.raw`(?<![\w./-])vercel`;
/** The forms of `vercel` the deploy rule refuses, by the name AGENTS.md gives each. */
export const FORMAS_DE_VERCEL: readonly (readonly [string, string])[] = [
  [
    "subcommand directly after",
    String.raw`${VERCEL}\s+(?:${SUBORDENES_VERCEL.join("|")})\b`,
  ],
  ["bare", String.raw`${VERCEL}\s*(?:$|[;&|)\n'"])`],
  ["--prod anywhere", String.raw`${VERCEL}\b${T}\s--prod\b`],
];
const DESPLIEGA = new RegExp(
  FORMAS_DE_VERCEL.map(([, fuente]) => fuente).join("|"),
);
const FUSIONA = new RegExp(String.raw`\bgh\b${T}\bpr\s+merge\b`);
/** Package runners, and the package scripts that reach the shared database. */
export const EJECUTORES_DE_PAQUETES = ["bun", "npm", "pnpm", "yarn"] as const;
export const GUIONES_DE_DATOS = ["db:migrate", "db:seed"] as const;
/** Script runners, and the scripts that reach the shared database. */
export const EJECUTORES_DE_GUIONES = [
  "bun",
  "node",
  "npx",
  "bunx",
  "tsx",
] as const;
export const GUIONES_COMPARTIDOS = [
  "scripts/migrate.ts",
  "scripts/seed.ts",
] as const;
const escapar = (texto: string) =>
  texto.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const MIGRA = new RegExp(
  String.raw`\b(?:${EJECUTORES_DE_PAQUETES.join("|")})\b${T}\b(?:${GUIONES_DE_DATOS.map(escapar).join("|")})\b|\b(?:${EJECUTORES_DE_GUIONES.join("|")})\b${T}(?:${GUIONES_COMPARTIDOS.map(escapar).join("|")})\b`,
);
/** A database on this machine, named in the command itself, is nobody's shared state. */
const BASE_LOCAL =
  /\bDATABASE_URL=["']?postgres(?:ql)?:\/\/[^\s"']*@(?:localhost|127\.0\.0\.1)[:/]/;

type ReglaDeComando = {
  regla: string;
  arreglo: string;
  /** Read by everyone, or only outside the orchestrator session. */
  soloCarriles?: true;
  /** `raiz` is the checkout the guard runs for, when known. */
  detiene: (texto: string, raiz?: string) => boolean;
};

const alguno = (patrones: RegExp[], texto: string) =>
  patrones.some((p) => p.test(texto));

/** In order: the first rule that matches either form names the refusal. */
const REGLAS_DE_COMANDO: ReglaDeComando[] = [
  {
    regla: "sin-ejecutar-remoto",
    arreglo: ARREGLOS.remoto,
    detiene: (t) =>
      /\b(curl|wget)\b[^;&]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/.test(t),
  },
  {
    regla: "sin-saltar-hooks",
    arreglo: ARREGLOS.hooks,
    detiene: (t) => alguno(HOOKS_SALTADOS, t),
  },
  {
    regla: "sin-force-push",
    arreglo: ARREGLOS.force,
    detiene: (t) => EMPUJE_FORZADO.test(t),
  },
  {
    regla: "main-solo-por-pr",
    arreglo: ARREGLOS.main,
    detiene: (t) => EMPUJE_A_MAIN.test(t),
  },
  {
    regla: "sin-destruir-trabajo",
    arreglo: ARREGLOS.destruir,
    detiene: (t) => {
      if (GIT_DESTRUCTIVO.some(([, patron]) => patron.test(t))) return true;
      const todo = GIT_TODO_EL_ARBOL.exec(t)?.[0];
      return (
        todo !== undefined &&
        !(SOLO_INDICE.test(todo) && !TOCA_ARBOL.test(todo))
      );
    },
  },
  {
    regla: "sin-borrado-amplio",
    arreglo: ARREGLOS.borrado,
    detiene: borradoAmplio,
  },
  {
    regla: "sin-mostrar-secretos",
    arreglo: ARREGLOS.mostrar,
    detiene: (t) => alguno(SECRETOS_MOSTRADOS, t),
  },
  {
    regla: "sql-destructivo",
    arreglo: ARREGLOS.sql,
    detiene: (t) => CLIENTE_SQL.test(t) && SQL_DESTRUCTIVO.test(t),
  },
  {
    regla: "contrato-base-intocable",
    arreglo: ARREGLOS.contrato,
    detiene: (t, raiz) => escribePorShell(t, enLaRaiz(esContratoBase, raiz)),
  },
  {
    regla: "guardia-no-se-edita-sola",
    arreglo: ARREGLOS.guardia,
    soloCarriles: true,
    detiene: (t, raiz) => escribePorShell(t, enLaRaiz(esRutaProtegida, raiz)),
  },
  {
    regla: "despliegue-solo-orquestador",
    arreglo: ARREGLOS.despliegue,
    soloCarriles: true,
    detiene: (t) =>
      DESPLIEGA.test(t) ||
      FUSIONA.test(t) ||
      (MIGRA.test(t) && !BASE_LOCAL.test(t)),
  },
];

export function evaluarComando(
  comando: string,
  entorno: Entorno = process.env,
  raiz?: string,
): Veredicto {
  const formas = [comando, normalizarComando(comando)];
  const orquestador = esOrquestador(entorno);
  for (const r of REGLAS_DE_COMANDO) {
    if (r.soloCarriles && orquestador) continue;
    if (formas.some((forma) => r.detiene(forma, raiz))) {
      return negar(r.regla, r.arreglo);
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

/**
 * The package.json scripts that define what CI's required check runs: the
 * root's, and each package's, which turbo calls by these names. A lane may
 * add dependencies and other scripts, and may add one of these; it may not
 * change or remove one that exists.
 */
export const GUIONES_DE_PUERTA = [
  "build",
  "check",
  "lint",
  "test",
  "typecheck",
] as const;

function guionesDe(contenido: string): Record<string, unknown> | null {
  try {
    const datos: unknown = JSON.parse(contenido);
    if (typeof datos !== "object" || datos === null) return null;
    const { scripts } = datos as { scripts?: unknown };
    return typeof scripts === "object" && scripts !== null
      ? (scripts as Record<string, unknown>)
      : {};
  } catch {
    return null;
  }
}

/**
 * Compares a package.json before and after an editor write. `antes` is null
 * when the file does not exist; `despues` is null when the edit cannot apply
 * (the tool itself will then fail). Shell writes are not seen here.
 */
export function evaluarGuionesDePuerta(
  antes: string | null,
  despues: string | null,
  entorno: Entorno = process.env,
): Veredicto {
  if (esOrquestador(entorno) || antes === null || despues === null) {
    return PERMITIDO;
  }
  const previos = guionesDe(antes);
  if (previos === null) return PERMITIDO;
  const nuevos = guionesDe(despues);
  if (nuevos === null) {
    return negar(
      "guardia-no-se-edita-sola",
      "The result would not be valid JSON, so the gate scripts (check, test, build, lint, typecheck) cannot be compared. Write valid JSON.",
    );
  }
  for (const nombre of GUIONES_DE_PUERTA) {
    if (nombre in previos && nuevos[nombre] !== previos[nombre]) {
      return negar("guardia-no-se-edita-sola", ARREGLOS.guardia);
    }
  }
  return PERMITIDO;
}

function reemplazar(
  contenido: string,
  viejo: unknown,
  nuevo: unknown,
  todos: unknown,
): string | null {
  if (typeof viejo !== "string" || typeof nuevo !== "string" || viejo === "") {
    return null;
  }
  if (!contenido.includes(viejo)) return null;
  return todos === true
    ? contenido.split(viejo).join(nuevo)
    : contenido.replace(viejo, () => nuevo);
}

/** The file as the editor tool would leave it, or null when that cannot be told. */
function resultadoDeEdicion(
  herramienta: string,
  entrada: Record<string, unknown>,
  antes: string | null,
): string | null {
  if (herramienta === "Write") {
    return typeof entrada.content === "string" ? entrada.content : null;
  }
  if (antes === null) return null;
  if (herramienta === "Edit") {
    return reemplazar(
      antes,
      entrada.old_string,
      entrada.new_string,
      entrada.replace_all,
    );
  }
  if (herramienta === "MultiEdit" && Array.isArray(entrada.edits)) {
    let actual: string | null = antes;
    for (const edicion of entrada.edits as Record<string, unknown>[]) {
      if (actual === null) return null;
      actual = reemplazar(
        actual,
        edicion?.old_string,
        edicion?.new_string,
        edicion?.replace_all,
      );
    }
    return actual;
  }
  return null;
}

function leerSiExiste(ruta: string): string | null {
  try {
    return readFileSync(ruta, "utf8");
  } catch {
    return null;
  }
}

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
        : evaluarComando(comando, entorno, raiz);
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
      if (ruta === null) return CARGA_INVALIDA;
      const porRuta = evaluarEscritura(ruta, raiz, entorno);
      if (!porRuta.permitido || basename(ruta) !== "package.json") {
        return porRuta;
      }
      const antes = leerSiExiste(isAbsolute(ruta) ? ruta : resolve(raiz, ruta));
      return evaluarGuionesDePuerta(
        antes,
        resultadoDeEdicion(herramienta, entrada, antes),
        entorno,
      );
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
    // The built-in patterns run on each line of the staged diff. A refusal
    // names only the rules that matched: nothing taken from the diff body,
    // not even a path, reaches the output.
    const hallados = new Set<string>();
    const leidos = await lineasDeGit(
      ["diff", "--cached", "-U0", "--no-color", "--no-ext-diff"],
      (linea) => {
        for (const nombre of reglas.secretos(linea)) hallados.add(nombre);
      },
    );
    if (!leidos) {
      rechazarCommit(
        "git could not read the staged changes, so nothing was scanned. Run `git status` and fix what it reports.",
      );
    }
    if (hallados.size > 0) {
      rechazarCommit(
        `The staged changes look like they contain: ${[...hallados].join(", ")}. Find the value in the staged changes, remove it and read it from process.env.`,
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
