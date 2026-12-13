#!/usr/bin/env python3
"""Run at the root of a clean, pre-migration Control Vivo checkout."""
import os
import re
import subprocess
from pathlib import Path

WEB = {"app", "components", "lib", "public", "tests", "next.config.ts",
       "tsconfig.json", "vercel.json"}
AGENT = Path("apps/agente")


def moved(path):
    first = path.parts[0]
    if first == "agente":
        return AGENT.joinpath(*path.parts[1:])
    return Path("apps/web") / path if first in WEB else path


def git(*args):
    return subprocess.check_output(["git", *args], text=True)


files = [Path(p) for p in git("ls-files", "-z").split("\0") if p]
if Path("apps/web").exists() or git("status", "--porcelain", "--untracked-files=no"):
    raise SystemExit("Run from a clean checkout before the move.")
subprocess.run(["bun", "install", "--frozen-lockfile"], check=True)
rewritten_typescript = []
Path("apps/web").mkdir(parents=True)
for source in sorted(WEB | {"agente"}):
    git("mv", source, str(moved(Path(source))))

for old in files:
    new = moved(old)
    if old == Path("video/preparar.mjs"):
        original = new.read_text()
        content = original.replace("../public/datos/", "../apps/web/public/datos/")
        content = content.replace("`public/geo/", "`apps/web/public/geo/")
        new.write_text(content)
        subprocess.run(["node_modules/.bin/biome", "format", "--write", str(new)], check=True)
        continue
    if old.suffix not in {".ts", ".tsx", ".md"} or old.name.startswith(".env"):
        continue
    original = new.read_text()
    content = original
    if old.suffix in {".ts", ".tsx"}:
        def relative(match):
            dest = Path(os.path.normpath(old.parent / match[1]))
            if not dest.parts or dest.parts[0] == "..":
                return match[0]
            path = os.path.relpath(moved(dest), new.parent)
            return '"' + (path if path.startswith(".") else "./" + path) + '"'

        content = re.sub(r'(?:(?<=from )|(?<=import\())"(\.\./[^"\n]+)"', relative, content)
        if old.parts[:2] == ("scripts", "datos"):
            content = content.replace("public/datos/", "apps/web/public/datos/")
            content = content.replace('process.cwd(), "public"', 'process.cwd(), "apps", "web", "public"')
        if old == Path("agente/agent/lib/cliente.ts"):
            content = content.replace("`lib/sesion.ts`", "`apps/web/lib/sesion.ts`")
        if old == Path("lib/atlas/fondos.test.ts"):
            content = content.replace('import { expect, test } from "bun:test";',
                'import { afterAll, beforeAll, expect, test } from "bun:test";\n'
                'import { resolve } from "node:path";')
            content = content.replace('\ntest(', '\nconst cwd = process.cwd();\n'
                'beforeAll(() => process.chdir(resolve(import.meta.dir, "../..")));\n'
                'afterAll(() => process.chdir(cwd));\n\ntest(', 1)
        if old == Path("lib/constancia/escenario.test.ts"):
            content = content.replace('const RAIZ = join(import.meta.dir, "..", "..")',
                                      'const RAIZ = join(import.meta.dir, "../../../..")')
    elif old.parts[0] == "agente":
        content = content.replace("../docs/agente.md", "../../docs/agente.md")
    else:
        content = re.sub(r'(?<=[`(\[])((?:\.\./)?)(app|public|components|lib|tests)/',
                         r'\1apps/web/\2/', content)
        content = re.sub(r'(?<=`)agente(?=[/`])|(?<=cd )agente\b', "apps/agente", content)
    if content != original:
        new.write_text(content)
        if old.suffix in {".ts", ".tsx"}:
            rewritten_typescript.append(str(new))

if rewritten_typescript:
    subprocess.run(["node_modules/.bin/biome", "check", "--write",
                    *rewritten_typescript], check=True)
