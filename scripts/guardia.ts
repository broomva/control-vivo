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

/**
 * The orchestrator session sets CONTROL_VIVO_ORQUESTADOR=1. It marks a role,
 * it is not a lock: the locks are branch protection, CI and who holds the
 * Vercel and database credentials.
 */
function esOrquestador(entorno: Entorno): boolean {
  return entorno.CONTROL_VIVO_ORQUESTADOR === "1";
}

/** Files that hold secrets. `.env.example` holds names only. */
export function esArchivoDeSecretos(ruta: string): boolean {
  const nombre = basename(ruta);
  if (nombre === ".env.example") return false;
  return /^\.env(\..+)?$/.test(nombre);
}

/** The gates themselves, and the schema every lane builds on. */
const RUTAS_DE_GUARDIA = [
  /^\.githooks\//,
  /^\.claude\/settings\.json$/,
  /^scripts\/guardia(\.test)?\.ts$/,
  /^scripts\/instalar-hooks\.ts$/,
  /^\.github\/workflows\//,
  /^\.gitleaks\.toml$/,
];
const CONTRATO_BASE = "packages/kernel/migrations/001_base.sql";

function rutaRelativa(ruta: string, raiz: string): string {
  const absoluta = isAbsolute(ruta) ? ruta : resolve(raiz, ruta);
  return relative(raiz, absoluta).split("\\").join("/");
}

export function evaluarLectura(ruta: string): Veredicto {
  if (esArchivoDeSecretos(ruta)) {
    return negar(
      "sin-leer-secretos",
      "Do not open env files: their values would land in the transcript. Read `.env.example` for the variable names; code reads values from process.env.",
    );
  }
  return PERMITIDO;
}

export function evaluarEscritura(
  ruta: string,
  raiz: string,
  entorno: Entorno = process.env,
): Veredicto {
  if (esArchivoDeSecretos(ruta)) {
    return negar(
      "sin-escribir-secretos",
      "Do not write env files. Name the variable in `.env.example` and in your PR; the orchestrator sets the value in Vercel and in the shared `.env.local`.",
    );
  }
  const rel = rutaRelativa(ruta, raiz);
  if (rel === CONTRATO_BASE) {
    return negar(
      "contrato-base-intocable",
      "001_base.sql is the contract between lanes. Add a new numbered migration in your lane's range instead.",
    );
  }
  if (
    !esOrquestador(entorno) &&
    RUTAS_DE_GUARDIA.some((patron) => patron.test(rel))
  ) {
    return negar(
      "guardia-no-se-edita-sola",
      "A gate is not edited by the agent it gates. Describe the change you need in your PR or to the orchestrator.",
    );
  }
  return PERMITIDO;
}

type ReglaDeComando = {
  regla: string;
  patron: RegExp;
  arreglo: string;
  /** Allowed when the session is the orchestrator's. */
  soloOrquestador?: boolean;
};

const RUTA_DE_GUARDIA_EN_COMANDO =
  "(\\.githooks/|\\.claude/settings\\.json|scripts/guardia|scripts/instalar-hooks|\\.github/workflows/|\\.gitleaks\\.toml|001_base\\.sql)";

const REGLAS_DE_COMANDO: ReglaDeComando[] = [
  {
    regla: "sin-saltar-hooks",
    patron:
      /--no-verify\b|\bgit\s+commit\b[^;&|]*\s-n\b|\bgit\s+(-c\s+core\.hookspath\b|config\b(?![^;&|]*--get)[^;&|]*core\.hookspath)/i,
    arreglo:
      "Hooks are not skipped or re-pointed. Fix what the hook reports; if it is a false positive, say so in your PR.",
  },
  {
    regla: "sin-force-push",
    patron:
      /\bgit\s+push\b[^;&|]*(\s--force\b|\s--force-with-lease\b|\s-f\b|\s\+[\w/.-]+)/,
    arreglo:
      "No force push. Add a new commit, or merge main into your branch, and push normally.",
  },
  {
    regla: "main-solo-por-pr",
    patron: /\bgit\s+push\b[^;&|]*(\s|:)main(\s|$)/,
    arreglo:
      "main only moves through a pull request with green CI. Push your branch and open a PR to main.",
  },
  {
    regla: "sin-destruir-trabajo",
    patron:
      /\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f|checkout\s+--\s+\.|restore\s+(--\S+\s+)*\.(\s|$)|branch\s+-D\b|worktree\s+remove|stash\s+(drop|clear))/,
    arreglo:
      "This discards work that may not be yours. Commit or stash what you have, name the files you want to undo, and leave other checkouts alone.",
  },
  {
    regla: "sin-ejecutar-remoto",
    patron: /\b(curl|wget)\b[^;&]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/,
    arreglo:
      "Do not pipe a download into a shell. Add the dependency with `bun add` or ask the orchestrator.",
  },
  {
    regla: "sin-mostrar-secretos",
    patron:
      /\b(cat|less|more|head|tail|bat|grep|rg|sed|awk|strings|xxd|od|nl|cut|open|code)\b[^;&|]*(^|[\s/"'=])\.env(?!\.example)(\.[\w.-]+)?(\s|["']|$)|\bprintenv\b|(^|[;&|]\s*)env\s*($|[|>])|\becho\b[^;&|]*\$\{?[A-Z_]*(KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL)/,
    arreglo:
      "This would print secret values into the transcript. Use the variable from process.env inside code; list names with `cut -d= -f1 .env.example`.",
  },
  {
    regla: "sql-destructivo",
    patron:
      /\b(drop\s+(schema|database)\s+(?!(if\s+exists\s+)?"?test_)|drop\s+table\b|truncate\s+|delete\s+from\s+"?spine_events|update\s+"?spine_events)/i,
    arreglo:
      "The shared database is not altered from a shell. Write a numbered migration; test in a throwaway schema with prepararBaseDePrueba(). spine_events is append-only.",
  },
  {
    regla: "guardia-no-se-edita-sola",
    patron: new RegExp(
      `(>>?|\\btee\\b|\\bsed\\s+-i|\\bmv\\b|\\bcp\\b|\\brm\\b|\\bchmod\\b)[^;&|]*${RUTA_DE_GUARDIA_EN_COMANDO}`,
    ),
    arreglo:
      "A gate is not edited by the agent it gates. Describe the change you need in your PR or to the orchestrator.",
    soloOrquestador: true,
  },
  {
    regla: "despliegue-solo-orquestador",
    patron:
      /(^|[;&|]\s*|\bbunx\s+|\bnpx\s+)vercel\b|\bgh\s+pr\s+merge\b|\bbun\s+run\s+db:(migrate|seed)\b/,
    arreglo:
      "Deploys, merges and changes to the shared database belong to the orchestrator. Finish your PR and say what needs to run after it merges.",
    soloOrquestador: true,
  },
];

/** Recursive deletes whose target is wide, outside the checkout, or the repository itself. */
function evaluarBorrado(comando: string): Veredicto {
  for (const segmento of comando.split(/&&|\|\||[;|\n]/)) {
    const partes = segmento.trim().split(/\s+/);
    const inicio = partes[0] === "sudo" ? 1 : 0;
    if (partes[inicio] !== "rm") continue;
    const banderas = partes.filter((p) => /^-[a-zA-Z]+$/.test(p)).join("");
    if (!/[rR]/.test(banderas) && !partes.includes("--recursive")) {
      continue;
    }
    const objetivos = partes
      .slice(inicio + 1)
      .filter((p) => !p.startsWith("-"))
      .map((p) => p.replace(/^["']|["']$/g, ""));
    for (const objetivo of objetivos) {
      const ancho =
        ["/", "~", "~/", ".", "./", "..", "*", ".git", "$HOME"].includes(
          objetivo,
        ) ||
        objetivo.includes("..") ||
        objetivo.startsWith("~") ||
        objetivo.startsWith("$") ||
        objetivo.endsWith("/*") ||
        /(^|\/)\.git(\/|$)/.test(objetivo) ||
        (objetivo.startsWith("/") &&
          !/^\/(private\/)?tmp\/[^/]+/.test(objetivo));
      if (ancho) {
        return negar(
          "sin-borrado-amplio",
          "Recursive delete of a wide or outside target. Delete only named paths inside your checkout or under /tmp.",
        );
      }
    }
  }
  return PERMITIDO;
}

export function evaluarComando(
  comando: string,
  entorno: Entorno = process.env,
): Veredicto {
  for (const r of REGLAS_DE_COMANDO) {
    if (r.soloOrquestador && esOrquestador(entorno)) continue;
    if (r.patron.test(comando)) return negar(r.regla, r.arreglo);
  }
  return evaluarBorrado(comando);
}

/** Patterns for the commit scan when gitleaks is not installed. */
const PATRONES_DE_SECRETO: { nombre: string; patron: RegExp }[] = [
  { nombre: "clave de Anthropic", patron: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  {
    nombre: "URL de base de datos con contraseña",
    patron:
      /postgres(ql)?:\/\/[^:\s/]+:[^@\s]+@(?!localhost|127\.0\.0\.1|postgres[:/])/,
  },
  { nombre: "llave privada", patron: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { nombre: "token de GitHub", patron: /gh[pousr]_[A-Za-z0-9]{30,}/ },
  { nombre: "llave de AWS", patron: /AKIA[0-9A-Z]{16}/ },
  { nombre: "token de Slack", patron: /xox[abp]-[A-Za-z0-9-]{10,}/ },
  { nombre: "token de Vercel", patron: /vc[a-z]_[A-Za-z0-9]{20,}/ },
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
      return negar(
        "main-solo-por-pr",
        "main only moves through a pull request with green CI. Push your branch and open a PR to main.",
      );
    }
  }
  return PERMITIDO;
}

type CargaClaude = {
  tool_name?: string;
  tool_input?: {
    command?: string;
    file_path?: string;
    notebook_path?: string;
  };
};

export function evaluarHerramienta(
  carga: CargaClaude,
  raiz: string,
  entorno: Entorno = process.env,
): Veredicto {
  const entrada = carga.tool_input ?? {};
  switch (carga.tool_name) {
    case "Bash":
      return evaluarComando(entrada.command ?? "", entorno);
    case "Read":
      return evaluarLectura(entrada.file_path ?? "");
    case "Edit":
    case "Write":
    case "MultiEdit":
    case "NotebookEdit":
      return evaluarEscritura(
        entrada.file_path ?? entrada.notebook_path ?? "",
        raiz,
        entorno,
      );
    default:
      return PERMITIDO;
  }
}

function git(args: string[]): { codigo: number; salida: string } {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return { codigo: r.status ?? 1, salida: r.stdout ?? "" };
}

function raizDelRepositorio(): string {
  const r = git(["rev-parse", "--show-toplevel"]);
  return r.codigo === 0
    ? r.salida.trim()
    : (process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
}

function rechazar(v: Extract<Veredicto, { permitido: false }>): never {
  console.error(`guardia [${v.regla}]: blocked.\nFix: ${v.arreglo}`);
  process.exit(2);
}

async function principal(modo: string | undefined): Promise<void> {
  if (modo === "claude-pretool") {
    let carga: CargaClaude;
    try {
      carga = JSON.parse(await Bun.stdin.text()) as CargaClaude;
    } catch {
      console.error(
        "guardia: could not read the hook payload, so the call is refused. Tell the orchestrator.",
      );
      process.exit(2);
    }
    const v = evaluarHerramienta(carga, raizDelRepositorio());
    if (!v.permitido) rechazar(v);
    return;
  }

  if (modo === "pre-commit") {
    const nombres = git([
      "diff",
      "--cached",
      "--name-only",
      "--diff-filter=ACMR",
    ]).salida.split("\n");
    const secretos = nombres.filter((n) => n && esArchivoDeSecretos(n));
    if (secretos.length > 0) {
      rechazar({
        permitido: false,
        regla: "sin-commitear-secretos",
        arreglo: `Unstage ${secretos.join(", ")}: env files never enter the repository.`,
      });
    }
    const hallados = secretosEnDiff(git(["diff", "--cached", "-U0"]).salida);
    if (hallados.length > 0) {
      rechazar({
        permitido: false,
        regla: "sin-commitear-secretos",
        arreglo: `The staged changes look like they contain: ${hallados.join(", ")}. Remove the value and read it from process.env.`,
      });
    }
    const gitleaks = spawnSync(
      "gitleaks",
      ["git", "--pre-commit", "--staged", "--redact", "--no-banner", "."],
      { stdio: "inherit" },
    );
    if (gitleaks.error === undefined && gitleaks.status !== 0) {
      rechazar({
        permitido: false,
        regla: "sin-commitear-secretos",
        arreglo:
          "gitleaks found a secret in the staged changes. Remove it. In tests, build keys with llaveDePrueba() instead of a literal.",
      });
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
