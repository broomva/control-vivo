# Control Vivo: agent primer

Hackathon build (GovTech Hackathon 2026, Reto de Reconstrucción, PNUD). Everything in this
repository is written during the event, from Saturday 13:00 COT. Submission closes Sunday.
Read this file before any edit. `CLAUDE.md` only imports it.

## What we are building

One platform for the emergency spending of every actor, with rules checked before money is
assigned and not only after. The challenge page is the authority:
https://hack.usecroma.com/retos/gasto-de-la-emergencia

What weighs most, in the challenge's words: solve the dynamic cupo well, and the alerts on
invoices. Forms matter least.

- The cupo of a rubro is a percentage of a total that changes with every commitment. The
  kernel defines how it is recalculated and what happens to a rubro left above its cap.
- Six pieces: registered actors, rubros with caps, validated vendors, assignment with cupo,
  invoice and receipt, permanent balance (invoiced <= assigned <= cap, any gap is an alert).
- An overpriced purchase, an atypical vendor or a duplicated invoice stops before the money
  moves. Every change of caps or assignments is recorded and auditable.
- The control must not stop urgent purchases: reallocating percentages is one quick action.
- DIAN (CUFE) and RUES checks are simulated and labelled as simulated in the interface.
- The coordinator defines rubros. Rubro display names may appear in the interface.
  Keep stored rubro codes off public surfaces.

## Layout

| Path | Owns |
|---|---|
| `packages/ontology` | Declarative contract: rubros, money states, actions, roles, alert levels, profiles. No I/O. |
| `packages/kernel` | PostgreSQL schema, migrations and the single action executor. All money writes live here. |
| `apps/agente/` | Vercel eve agent. Build with Node 24. |
| `scripts/` | Repository-wide data regeneration and script entry points. |
| `apps/web/app/` | Next.js App Router: Mesa de Control (authenticated) and Vista Ciudadana (public). |
| `apps/web/app/api/actions/[actionId]/route.ts` | The only write endpoint. Calls the kernel. |
| `apps/web/lib/` | Auth, database pool, analytics and advisor clients. |

## Cómo indexar este repositorio

Antes de abrir archivos al azar o emitir hallazgos, sigue este orden:

1. Empieza por `docs/INDICE-AGENTES.md`: revisa el mapa de áreas y la lista de invariantes, y luego busca con `rg` por la palabra clave de la invariante para ubicar su implementación y sus pruebas.
2. Revisa `packages/ontology` antes que `apps/` para cualquier regla compartida de dinero, cupo dinámico, privacidad, precios de referencia, roles o acciones.
3. Lee `packages/kernel/migrations/` en orden numérico (`001` a `062`) para entender el modelo de datos y las restricciones aplicadas en PostgreSQL.
4. Ejecuta `bun test` y `bun run check` antes de afirmar resultados o cerrar una revisión.
5. Nunca abras ni leas `.env.local`.
6. Trata `apps/web/public/datos/` como datos publicados: haz solo chequeos agregados o de esquema y no vuelques archivos completos al contexto.

**Reglas de revisión:** todo hallazgo debe citar ruta y número de línea (`ruta:linea`) y acompañarse de un comando exacto que lo reproduzca.

## Stack

Bun (package manager, scripts, tests), TypeScript strict, Next.js 16, Tailwind v4, Biome,
Better Auth, PostgreSQL on Neon through the `pg` driver, ClickHouse Cloud over HTTPS,
Vercel. Do not add an ORM, a second database driver or a state library without asking.

## Rules of the kernel

1. Money is integer COP in `bigint` columns. No floats anywhere on the money path.
2. Money has four states per rubro: `libre`, `apartada`, `contratada`, `pagada`, plus
   `sin_respaldo` for commitments left uncovered by a budget cut.
3. Every write goes through `POST /api/actions/:actionId` with
   `{ payload, mode: "commit" | "simulate", idempotencyKey }`. `simulate` runs the same
   code in a transaction that rolls back.
4. The executor locks the workspace row with `SELECT ... FOR UPDATE` before any handler
   runs: that row holds the total every cap derives from, so money writes in a workspace
   run one at a time. A cap in pesos is never stored; `estadoCupo` in
   `packages/ontology/src/cupo.ts` recalculates it from the current total, and the check
   happens inside that transaction.
5. Invoices are unique per `(workspace_id, nit, invoice_number, tipo)` through a database
   constraint, not through a query.
6. Every committed action appends one hash-chained row to `spine_events`. Rows are never
   updated or deleted.
7. PostgreSQL decides. ClickHouse, the Claude advisor and any other service only read or
   advise; if one is down, the money path still works.

## Working rules

- Stay inside the file scope named in your task. Another lane owns the rest.
- Work on your own branch and open a pull request to `main`. No force push, no
  `--no-verify`. `main` only moves through a pull request with green CI, and the
  orchestrator merges.
- The schema in `packages/kernel/migrations/001_base.sql` is the contract between lanes.
  Do not edit it; add a new numbered file in your lane's range if you need a column.
- An action is one definition in `packages/ontology/src/acciones/` plus one handler in
  `packages/kernel/src/handlers/`, registered with `registrarHandler`. A handler returns
  `{ decision, alertas, datos }` and never commits, rolls back, writes `spine_events`,
  `alertas` or `idempotency_keys`: the executor does that. A handler that blocks returns
  `decision: "bloqueado"` with a `bloqueo` alert; it does not throw.
- Kernel tests use `prepararBaseDePrueba()` from `packages/kernel/src/pruebas.ts`: a real
  PostgreSQL in a throwaway schema, dropped at the end.
- CI scans every pull request for secrets; the local commit hook does too once you turn it
  on (it is opt-in, see "Safe autonomy"). In tests, build idempotency keys with
  `llaveDePrueba()` instead of a string literal, which the scanner reads as a credential.
- Before you say a task is done, run `bun run check` and `bun test` and paste the output.
  Kernel tests run against a real PostgreSQL in a throwaway schema.
- Secrets live in `.env.local` (git-ignored) and in Vercel. Never print, log or commit one.
- Interface text is Spanish (Colombia). Domain terms keep the names in `packages/ontology`.
- Fictional buyers, suppliers and transactions are for internal tests only. Keep
  them out of public routes, agent answers and downloads. Keep existing test fixtures.
  New tests may create synthetic rows inline in a throwaway database schema.
  Keep those rows in the test schema. Do not commit new seed data, fixture files,
  demo data or published datasets for tests.
- Use real records from SECOP II on datos.gov.co (`scripts/datos/fuentes.ts`), Croma,
  PostgreSQL and ClickHouse. Cached records are valid.
- Never use the label "demo" in user-visible text, public data or downloads.
  Internal identifiers are exempt.
- Preserve the source spelling of public buyer and supplier names through `partePublica`,
  including natural persons. Exclude document numbers used as names. `nombrePublicable`
  rejects names containing only digits after removing spaces, periods and hyphens.
  Keep document fields and stored budget codes off public surfaces. Describe record
  signals as facts, never accusations.
- No number appears in the interface or the README unless the running system computed it.

## Safe autonomy

Agents and people work here without asking permission for each step. What holds by
default is CI and GitHub's branch and push protection. The opt-in guard (below) refuses
an enumerated set of editor writes and shell forms and is best effort for everything
else. If a check stops you, it names the rule and the fix: do the fix, do not look for a
way around.

**Do without asking:** read anything except env files; edit inside your task's file
scope; add a numbered migration in your range; run `bun run check`, `bun test`,
`bun run build`, `bun run dev`; commit; push your own branch; open or update your pull
request; run any action in `simulate`.

**Ask the orchestrator or a person first:** a change outside your file scope; a new
dependency, service or environment variable; any change to a gate (the files listed
under "guardia-no-se-edita-sola" below); a decision about scope, about what the product
shows, or one that is hard to undo.

**Never:** print, open or commit a secret; skip or re-point a hook; force push; push to
`main`; discard work that is not yours (another branch, another checkout, another
lane's files); deploy, merge or migrate the shared database from a lane; put a real
company or person in `db:seed` or test records, or state a number the running system
did not compute.

| Rule | Where it is enforced |
|---|---|
| No secret reaches the repository | by default, two checks. The secret-scan step of the `ci` job of `.github/workflows/ci.yml` runs gitleaks 8.30.1 over every commit reachable from the pull request (main's history plus the branch) and on every push to `main`; branch protection requires that job to merge. GitHub push protection refuses a push holding a secret in a format it recognises. The opt-in pre-commit hook (below) is a local aid: env file names, a few known key shapes, and gitleaks when installed |
| No secret reaches a transcript | nothing machine-enforces this by default. CI's secret scan and GitHub push protection cover commits and pushes, not a transcript. The opt-in Claude Code hook (below), when wired, refuses a `Read` of an env file and a `Grep` aimed at one; for the shell it is best effort: it refuses the forms that print an env file or echo a secret variable listed in the guard's tables (below) |
| Hooks are not skipped | nothing enforces this: the git hooks are off on a fresh clone, and once on, `--no-verify` or a changed hooks path skips them. The default checks do not depend on them: CI's secret scan runs on every pull request and push protection on every push, whatever happened locally. They do not cover the same ground as the local hook: CI runs gitleaks alone, without the hook's env-file-name and built-in pattern checks. The opt-in Claude Code hook, when wired, is best effort here: it refuses the forms listed in the guard's tables (below), `--no-verify`, `git commit -n` and the hooks-path forms. It allows `bun run hooks:quitar`, the documented off switch (below), and it does not see a direct edit of `.git/config` (shell or editor), `git config include.path`, or an abbreviated flag that git accepts, such as `git commit --no-veri` |
| `main` moves only by pull request with green CI | GitHub branch protection (pull request required, `ci` required, no force push, no deletion, admins included), set on `main` by the orchestrator; check it with `gh api repos/broomva/control-vivo/branches/main/protection`. The opt-in `pre-push` hook also refuses a push to `main` |
| Lint, types, tests against PostgreSQL and the build pass | the `ci` job of `.github/workflows/ci.yml` on every pull request and every push to `main`, required by branch protection |
| A gate is not edited by the agent it gates (`guardia-no-se-edita-sola`): `.githooks`, `.github/workflows`, `.claude/settings.json`, `.claude/settings.local.json`, `.gitleaks.toml` (protected if created), `scripts/guardia.ts`, `scripts/guardia.test.ts`, `scripts/instalar-hooks.ts`, `turbo.json` (for an editor write, a path equal to one of these or inside it, within this checkout; for the shell, the wider rule in the next column; an absolute path outside the checkout is never protected), and the gate scripts (`build`, `check`, `lint`, `test`, `typecheck`) of every `package.json` | no machine check by default: the control is the independent review of every pull request before it merges (branch protection requires a pull request, not an approving review). The opt-in hook, when wired, refuses outside the orchestrator session an editor write (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`) to the listed files; for the shell it is best effort: it refuses the forms listed in the guard's tables (below), and it does not see a tool that rewrites a file as a side effect (`bunx biome format --write turbo.json`), a parent folder (`rm -rf .github`, `git rm -r scripts`, `mv .claude …`), a glob (`rm scripts/guardia*`), or other write forms such as `sed --in-place`, `>|` or `find … -delete`. The editor matches the exact path. The shell refuses a relative word that contains a protected path as consecutive segments (`apps/web/turbo.json`, `../otro/.githooks/pre-commit`) or begins with the last segments of one (`settings.json`, `guardia.ts`, `workflows/…`), wherever that word points; it reads an absolute path inside the checkout the same way from the checkout's root, and only an absolute path outside the checkout is unprotected. So a package's own `turbo.json` is not protected by the editor, and the shell refuses the listed write forms on it because the word contains `turbo.json`. It also refuses an editor write (`Write`, `Edit`, `MultiEdit`) that changes or removes an existing gate script in a `package.json`; it allows every other change there, such as a dependency or a new script. It does not see a shell write to a `package.json`, and it does not guard other files that change what CI runs, such as `biome.json`, `bunfig.toml`, `apps/web/tsconfig.json`, `apps/web/next.config.ts`, the tracked `.gitleaksignore` (which can suppress individual findings) or any test other than `scripts/guardia.test.ts`: for those the only control is that review |
| The base schema is not edited | no machine check by default: what protects `001_base.sql` today is the orchestrator reading that path in every pull request's diff. The opt-in hook, when wired, refuses an editor write to it for everyone, the orchestrator included; for the shell it is best effort: it refuses the forms listed in the guard's tables (below), for everyone, and it does not see a parent folder (`rm -rf packages/kernel/migrations`) or a glob (`rm packages/kernel/migrations/*.sql`) |
| No destructive git, wide delete or destructive SQL from a shell | nothing local by default. On GitHub, branch protection refuses a force push to `main` and its deletion. The opt-in Claude Code hook, when wired, is best effort here: it refuses the forms listed in the guard's tables (below) only: destructive git (`reset --hard`, `clean -f`, `branch -D`, `worktree remove` or `prune`, `stash drop` or `clear`, `checkout .`, `restore .`), recursive deletes of wide or outside targets, and selected SQL statements sent through `psql`, `clickhouse`, `mysql` or `pg_restore` (`DROP SCHEMA` or `DROP DATABASE`, except a schema or database whose name starts with `test_`, `DROP TABLE`, `TRUNCATE`, `DELETE` or `UPDATE` on `spine_events`) |
| Deploy, merge and shared-database migration are the orchestrator's | who holds the Vercel and database credentials; a merge also needs a pull request with green `ci` (branch protection). The opt-in hook, when wired, is best effort here: outside the orchestrator session it refuses the forms listed in the guard's tables (below): `vercel` (bare, with one of `deploy`, `promote`, `rollback`, `redeploy`, `env`, `link`, `pull`, `alias`, `domains`, `remove` or `rm` written directly after `vercel`, or with `--prod` anywhere in the command; a subcommand after a flag, such as `vercel --scope x deploy`, `vercel --cwd apps/web deploy` or `vercel --scope x env ls`, passes this rule, and so does a flag-only form such as `vercel --yes`; a command that ends in a bare `env`, such as `vercel --scope x env`, is refused by the secrets rule instead, and that rule refuses a bare `vercel env` in the orchestrator session too), `gh pr merge`, `bun`/`npm`/`pnpm`/`yarn` running `db:migrate` or `db:seed`, and `bun`/`node`/`npx`/`bunx`/`tsx` running `packages/kernel/scripts/migrate.ts` or `packages/kernel/scripts/seed.ts` (the guard matches the suffixes `scripts/migrate.ts` and `scripts/seed.ts`); migrate and seed pass when the command itself names a local `DATABASE_URL`. The prices entry points (`db:precios:migrar`, `db:precios`, `packages/kernel/scripts/precios/`) are outside the matcher |
| Every money write obeys the cap, for people and agents alike | the kernel: `POST /api/actions/:actionId` is the only write endpoint; the executor checks the role and locks the workspace, and `asignacion.crear` refuses an amount above the rubro's cupo (`CUPO_EXCEDIDO`, `RUBRO_CONGELADO`) inside that transaction (`packages/kernel/src/handlers/presupuesto/presupuesto.test.ts`) |
| The product's own agent cannot move money alone | two separate checks. The kernel's role check: `service_agent` may run only `agente.nota`, `proveedor.inscribir`, `factura.registrar` and `sistema.ping`; every other action, assigning, approving, receiving and paying included, refuses it with `ROL_NO_AUTORIZADO` (pinned for `recibido.registrar` in `packages/kernel/src/handlers/compras/compras.test.ts`). The product agent's confirmation policy, in `apps/agente/`: it commits only an action it simulated first, with a one-use key bound to that payload; in an interactive session each commit needs a person's approval (`user-approval`), and a scheduled round may commit only `agente.nota` (`apps/agente/tests/reglas.test.ts`) |

Pull request reviewers check rules without general automated enforcement. Changes must
stay within the assigned file scope. Records in `db:seed` and tests must never contain
real names. Signals must describe facts, never accusations. The running system must
compute every number shown in the interface or README.

The git hooks are an opt-in local aid, off on a fresh clone; nothing runs them on
install. `bun run hooks:instalar` points this checkout at `.githooks/`; when a hooks path
is already set, or git's own hooks folder already holds hooks, it leaves them in place and
exits 0 without activating `.githooks/`. `bun run hooks:quitar` removes that setting; it is the documented way to turn the hooks
off, so the guard does not refuse it. All worktrees of a repository share that
setting; when there is more than one, either command says so before it writes, from the
primary checkout or from any worktree. The pre-commit hook does not run on a merge commit that `git merge` creates on
its own; CI scans those.

The Claude Code hook is opt-in and not wired by default. To use it in your own session,
add a `PreToolUse` hook to your local, untracked `.claude/settings.local.json` with
matcher `Bash|Read|Grep|Edit|Write|MultiEdit|NotebookEdit` and command
`bun "$CLAUDE_PROJECT_DIR/scripts/guardia.ts" claude-pretool`. It reads each shell command
as one string and refuses any command that merely mentions a marker: a commit message
naming a forced push or a push to `main`, or holding a flag-like word such as `-n`
(`git commit -m "fix: handle -n flag"` is refused), a heredoc writing that text into a test,
`bun run db:migrate` against a local database that was exported earlier or is named
without a user. It also refuses `git restore turbo.json` from a lane, so a lane cannot
undo a formatter's rewrite of `turbo.json` itself: ask the orchestrator session to restore
it. It decides only the tools in that matcher; any other tool name passes. An
error inside the hook refuses with exit 2 and a message, but a failure before it starts,
such as Bun missing from `PATH`, does not refuse: Claude Code lets the call through. It is
a guard against mistakes, not a security boundary.

What the guard claims for shell commands is the set its tables enumerate in
`scripts/guardia.test.ts`, and nothing more: `tabla generada: rutas protegidas` (each
protected path and the base migration, by `rm`, `rm -rf`, `mv`, `git rm`, `git rm -r`,
`>` redirection, `Write`, `Edit`, `MultiEdit` and `NotebookEdit`, each spelled bare, with a trailing slash, with `./`,
double-quoted, single-quoted and with a `..` inside the path, as in
`scripts/datos/../guardia.ts`), `tabla generada: ruta de hooks y empuje forzado`,
`tabla generada: quitar del índice no es escribir`, `tabla: despliegue a producción`,
`tabla: cada alternativa que AGENTS.md nombra` (every git form, SQL client and statement,
`vercel` form and subcommand, and migrate or seed runner this section names, one row each), and
the cases in `comandos que la guardia detiene` and `hallazgos de la revisión
independiente` (rounds 1 and 2). Each `tabla` above has its size written as a number in its
test; the case blocks `comandos que la guardia detiene` and `hallazgos de la revisión
independiente` have no size number, so deleting a case there is silent. A form outside
those tables may pass.

`CONTROL_VIVO_ORQUESTADOR=1` marks the orchestrator's session for the hook. It is a
role label, not a lock.

## Out of scope

No external API on the critical path. No SSO or LDAP. No GPS, QR or offline mode. No
proactive WhatsApp templates. No separate MCP server. No image generation.

## Commands

| Command | Does |
|---|---|
| `bun install` | Install dependencies |
| `bun run dev` | Start the app on localhost |
| `bun run check` | Biome lint and format check, route types, then `tsc --noEmit` |
| `bun run format` | Apply Biome fixes |
| `bun test` | Run all tests |
| `bun run db:migrate` | Apply `packages/kernel/migrations/*.sql` in order |
| `bun run db:seed` | Load the fictional workspace for internal tests |

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `apps/web/node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `apps/web/node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
