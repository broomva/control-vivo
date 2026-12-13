#!/usr/bin/env bun
/**
 * Turns the repository's git hooks on or off. Nothing runs it on install:
 *
 *   bun run hooks:instalar   point git at `.githooks/`
 *   bun run hooks:quitar     remove that setting
 *
 * It acts only when this package is the top of its own git checkout: outside
 * a checkout, or in a copy inside some other repository, it changes nothing.
 * All worktrees of a repository share one configuration file, so when there
 * is more than one the setting reaches the primary checkout and every linked
 * worktree; the command says so before it writes, from any of them. An existing hooks path, or executable hooks in the default hooks
 * folder, are left alone and the reason is printed.
 */
import { spawnSync } from "node:child_process";
import {
  accessSync,
  constants,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";

/** The folder that holds this package's package.json. */
const RAIZ_DEL_PAQUETE = resolve(import.meta.dir, "..");
const RUTA = ".githooks";

function git(args: string[]): { ok: boolean; salida: string } {
  const r = spawnSync("git", args, {
    cwd: RAIZ_DEL_PAQUETE,
    encoding: "utf8",
  });
  return { ok: r.status === 0, salida: (r.stdout ?? "").trim() };
}

function real(ruta: string): string {
  try {
    return realpathSync(ruta);
  } catch {
    return ruta;
  }
}

/** Executable hook files already in the default folder, ignoring git's samples and folders. */
function hooksPropios(carpeta: string): string[] {
  try {
    return readdirSync(carpeta).filter((nombre) => {
      if (nombre.endsWith(".sample")) return false;
      try {
        if (!statSync(join(carpeta, nombre)).isFile()) return false;
        accessSync(join(carpeta, nombre), constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

/** Why this package cannot be configured, or null when it can. */
function fueraDeSuCheckout(): string | null {
  const arriba = git(["rev-parse", "--show-toplevel"]);
  if (!arriba.ok || arriba.salida === "") {
    return "not inside a git checkout; nothing changed.";
  }
  if (real(arriba.salida) !== real(RAIZ_DEL_PAQUETE)) {
    return `this package is not the top of its git checkout (that is ${arriba.salida}); nothing changed.`;
  }
  return null;
}

/**
 * The warning for a repository with more than one worktree: they all share
 * one configuration file, whichever of them runs the command.
 */
function avisoDeWorktree(): string | null {
  const lista = git(["worktree", "list", "--porcelain"]);
  const comun = git(["rev-parse", "--git-common-dir"]);
  if (!lista.ok || !comun.ok) return null;
  const cuantos = lista.salida
    .split("\n")
    .filter((linea) => linea.startsWith("worktree ")).length;
  if (cuantos < 2) return null;
  const compartida = real(resolve(RAIZ_DEL_PAQUETE, comun.salida));
  return `this repository has ${cuantos} worktrees: the setting lives in ${join(compartida, "config")}, shared by the primary checkout and every worktree.`;
}

function instalar(decir: (linea: string) => void): number {
  const fuera = fueraDeSuCheckout();
  if (fuera !== null) {
    decir(fuera);
    return 0;
  }
  const actual = git(["config", "--get", "core.hooksPath"]).salida;
  if (actual === RUTA) {
    decir(`git hooks already active from ${RUTA}/`);
    return 0;
  }
  if (actual !== "") {
    decir(
      `this machine already uses its own git hooks (${actual}); left as is. The repository's checks still run in CI.`,
    );
    return 0;
  }
  // An empty hooks path counts as unset: look in git's default folder, not
  // where an empty path would point.
  const comun = git(["rev-parse", "--git-common-dir"]).salida;
  const propios = hooksPropios(join(resolve(RAIZ_DEL_PAQUETE, comun), "hooks"));
  if (propios.length > 0) {
    decir(
      `this checkout already has its own hooks (${propios.join(", ")}); left as is.`,
    );
    return 0;
  }
  const aviso = avisoDeWorktree();
  if (aviso !== null) decir(aviso);
  git(["config", "--local", "core.hooksPath", RUTA]);
  if (git(["config", "--get", "core.hooksPath"]).salida !== RUTA) {
    decir(
      `could not activate the git hooks; run: git config core.hooksPath ${RUTA}`,
    );
    return 1;
  }
  decir(
    `git hooks active from ${RUTA}/. To turn them off: bun run hooks:quitar`,
  );
  return 0;
}

function quitar(decir: (linea: string) => void): number {
  const fuera = fueraDeSuCheckout();
  if (fuera !== null) {
    decir(fuera);
    return 0;
  }
  const local = git(["config", "--local", "--get", "core.hooksPath"]).salida;
  if (local === "") {
    decir("this repository sets no hooks path; nothing to remove.");
    return 0;
  }
  if (local !== RUTA) {
    decir(
      `the hooks path here is ${local}, not set by hooks:instalar; left as is.`,
    );
    return 0;
  }
  const aviso = avisoDeWorktree();
  if (aviso !== null) decir(aviso);
  git(["config", "--local", "--unset", "core.hooksPath"]);
  if (git(["config", "--local", "--get", "core.hooksPath"]).salida !== "") {
    decir(
      "could not remove the setting; run: git config --unset core.hooksPath",
    );
    return 1;
  }
  decir(`git hooks from ${RUTA}/ turned off.`);
  return 0;
}

if (import.meta.main) {
  const decir = (linea: string) => console.log(`guardia: ${linea}`);
  const orden = process.argv[2];
  if (orden === undefined) process.exit(instalar(decir));
  if (orden === "quitar") process.exit(quitar(decir));
  console.error("usage: instalar-hooks.ts [quitar]");
  process.exit(64);
}
