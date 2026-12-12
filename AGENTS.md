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
- Rubros are data defined by the coordinator. The statutory rubros are seed data.

## Layout

| Path | Owns |
|---|---|
| `packages/ontology` | Declarative contract: rubros, money states, actions, roles, alert levels, profiles. No I/O. |
| `packages/kernel` | PostgreSQL schema, migrations and the single action executor. All money writes live here. |
| `app/` | Next.js App Router: Mesa de Control (authenticated) and Vista Ciudadana (public). |
| `app/api/actions/[actionId]/route.ts` | The only write endpoint. Calls the kernel. |
| `lib/` | Auth, database pool, analytics and advisor clients. |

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
- A commit hook scans for secrets. In tests, build idempotency keys with
  `llaveDePrueba()` instead of a string literal, which the scanner reads as a credential.
- Before you say a task is done, run `bun run check` and `bun test` and paste the output.
  Kernel tests run against a real PostgreSQL in a throwaway schema.
- Secrets live in `.env.local` (git-ignored) and in Vercel. Never print, log or commit one.
- Interface text is Spanish (Colombia). Domain terms keep the names in `packages/ontology`.
- Seed data is fictional: invented companies, NITs and people. No real company names.
- No number appears in the interface or the README unless the running system computed it.

## Safe autonomy

Agents and people work here without asking permission for each step, because the
dangerous steps are closed by a check and not by a promise. If a check stops you, it
names the rule and the fix: do the fix, do not look for a way around.

**Do without asking:** read anything except env files; edit inside your task's file
scope; add a numbered migration in your range; run `bun run check`, `bun test`,
`bun run build`, `bun run dev`; commit; push your own branch; open or update your pull
request; run any action in `simulate`.

**Ask the orchestrator or a person first:** a change outside your file scope; a new
dependency, service or environment variable; any change to a gate (the files listed
under "guardia-no-se-edita-sola" below); a decision about scope, about what the demo
shows, or one that is hard to undo.

**Never:** print, open or commit a secret; skip or re-point a hook; force push; push to
`main`; discard work that is not yours (another branch, another checkout, another
lane's files); deploy, merge or migrate the shared database from a lane; put a real
company or person in seed data; state a number the running system did not compute.

| Rule | Where it is enforced |
|---|---|
| No secret reaches the repository | `scripts/guardia.ts pre-commit` (env files, known key shapes, gitleaks when installed) and the CI secret scan over the whole history |
| No secret reaches a transcript | `scripts/guardia.ts claude-pretool` refuses to open, search or print env files and to echo secret variables (Claude Code only; other harnesses rely on this file) |
| Hooks are not skipped | the same hook refuses `--no-verify` and a changed hooks path; CI runs the scan again where no local flag reaches |
| `main` moves only by pull request with green CI | GitHub branch protection (pull request required, `ci` required, no force push, no deletion, admins included), set by the orchestrator when this section merged; check it with `gh api repos/broomva/control-vivo/branches/main/protection`. Also `scripts/guardia.ts pre-push` |
| Lint, types, tests against PostgreSQL and the build pass | `.github/workflows/ci.yml` on every pull request |
| A gate is not edited by the agent it gates (`guardia-no-se-edita-sola`): `.githooks/`, `.claude/settings.json`, `scripts/guardia*.ts`, `scripts/instalar-hooks.ts`, `.github/workflows/`, `.gitleaks.toml` | the hook refuses the edit outside the orchestrator session; the orchestrator reads the diff of every pull request before merging |
| The base schema is not edited | the hook refuses writes to `001_base.sql` for everyone, the orchestrator included, through the editor and through the shell |
| No destructive git, wide delete or destructive SQL from a shell | the hook (`sin-destruir-trabajo`, `sin-borrado-amplio`, `sql-destructivo`) |
| Deploy, merge and shared-database migration are the orchestrator's | the hook outside the orchestrator session (`vercel`, `gh pr merge`, `db:migrate`, `db:seed` and their scripts; migrate and seed pass when the command itself names a local `DATABASE_URL`); in practice, who holds the Vercel and database credentials |
| Every money write obeys the cap, for people and agents alike | the kernel: one endpoint, one executor that checks the role and locks the workspace. The cap check itself arrives with the budget lane's handlers (pull request #1); until that merges no money action is registered |
| The product's own agent cannot move money alone | role `service_agent` in the ontology and the kernel's role check today; simulate before commit and human approval on commit arrive with the agent itself |

What is not enforced by a machine: staying inside your file scope, fictional seed data,
and "no number the system did not compute". Those are checked when the pull request is
read.

The hook for Claude Code reads each shell command as one string and refuses when a rule's
marker appears anywhere in it, also inside `sh -c`, after `cd x &&` or in a commit
message. So it sometimes refuses an honest command that only mentions a marker: run the
two commands separately, or put the text in a file. It is a guard against mistakes, not a
security boundary, and a command written to dodge it will dodge it. An agent on another
harness is bound by this file, the git hooks and CI. The locks that do not depend on the
hook are branch protection, CI and who holds the deploy and database credentials.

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
| `bun run db:seed` | Load the fictional demo workspace |

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
