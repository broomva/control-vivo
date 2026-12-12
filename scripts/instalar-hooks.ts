#!/usr/bin/env bun
/**
 * Runs after `bun install`. Points git at `.githooks/` unless the machine
 * already has its own hooks path, which is left alone. Never fails the
 * install: outside a git checkout (a Vercel build, a tarball) it does nothing.
 */
import { spawnSync } from "node:child_process";

function git(args: string[]): { ok: boolean; salida: string } {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return { ok: r.status === 0, salida: (r.stdout ?? "").trim() };
}

try {
  if (git(["rev-parse", "--is-inside-work-tree"]).salida === "true") {
    const actual = git(["config", "--get", "core.hooksPath"]).salida;
    if (actual === "") {
      git(["config", "core.hooksPath", ".githooks"]);
      console.log("guardia: git hooks active from .githooks/");
    } else if (actual !== ".githooks") {
      console.log(
        `guardia: this machine already uses its own git hooks (${actual}); left as is.`,
      );
    }
  }
} catch {
  // An install must not fail because hooks could not be set.
}
