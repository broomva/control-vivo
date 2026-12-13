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
| `apps/agente/` | Vercel eve agent. Build with Node 24. |
| `scripts/` | Repository-wide data regeneration and demo entry points. |
| `apps/web/app/` | Next.js App Router: Mesa de Control (authenticated) and Vista Ciudadana (public). |
| `apps/web/app/api/actions/[actionId]/route.ts` | The only write endpoint. Calls the kernel. |
| `apps/web/lib/` | Auth, database pool, analytics and advisor clients. |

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
  `--no-verify`. Only the orchestrator commits the foundation and merges on `main`.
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
