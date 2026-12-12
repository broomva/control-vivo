#!/usr/bin/env bun
/**
 * Runs after `bun install`. Points git at `.githooks/` only on a machine
 * that has no hooks of its own: an existing hooks path, or executable hooks
 * in the default hooks folder, are left alone and the reason is printed.
 * Never fails the install: outside a git checkout (a Vercel build, a
 * tarball) it does nothing.
 */
import { spawnSync } from "node:child_process";
import { accessSync, constants, readdirSync } from "node:fs";
import { join } from "node:path";

function git(args: string[]): { ok: boolean; salida: string } {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return { ok: r.status === 0, salida: (r.stdout ?? "").trim() };
}

/** Executable hooks already in the default folder, ignoring git's samples. */
function hooksPropios(carpeta: string): string[] {
  try {
    return readdirSync(carpeta).filter((nombre) => {
      if (nombre.endsWith(".sample")) return false;
      try {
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

function instalar(): string {
  if (git(["rev-parse", "--is-inside-work-tree"]).salida !== "true") return "";
  const actual = git(["config", "--get", "core.hooksPath"]).salida;
  if (actual === ".githooks") return "";
  if (actual !== "") {
    return `this machine already uses its own git hooks (${actual}); left as is. The repository's checks still run in CI.`;
  }
  const porDefecto = git(["rev-parse", "--git-path", "hooks"]).salida;
  const propios = hooksPropios(porDefecto);
  if (propios.length > 0) {
    return `this checkout already has its own hooks (${propios.join(", ")}); left as is. To use the repository's, run: git config core.hooksPath .githooks`;
  }
  git(["config", "core.hooksPath", ".githooks"]);
  return git(["config", "--get", "core.hooksPath"]).salida === ".githooks"
    ? "git hooks active from .githooks/"
    : "could not activate the git hooks; run: git config core.hooksPath .githooks";
}

try {
  const mensaje = instalar();
  if (mensaje !== "") console.log(`guardia: ${mensaje}`);
} catch {
  // An install must not fail because hooks could not be set.
}
