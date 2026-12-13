# Decisiones

Estados posibles: activa, reemplazada o descartada. Una decisión que cambia no se borra: se marca como reemplazada y se registra la nueva. Una decisión ya tomada no se vuelve a proponer como nueva.

---

## D-01 · Ramas propias y PR a `main`; solo el orquestador fusiona

- **Fecha:** 2026-12-12, antes de las 13:00 COT.
- **Decisión:** cada persona trabaja en su rama (`lane/*`, `qa/*`, `docs/*`, `chore/*`) y abre un PR. Solo el orquestador fusiona en `main` y toca la fundación. No se hace force push ni se usa `--no-verify`.
- **Motivo:** evitar que varias líneas de trabajo pisen el contrato común en un evento de 24 horas.
- **Alternativas consideradas:** no documentadas.
- **Consecuencia:** el agente de sincronización nunca sube a `main` y los cambios de memoria también van por PR.
- **Estado:** activa. Fuente: `AGENTS.md`.

## D-02 · Stack cerrado

- **Fecha:** 2026-12-12.
- **Decisión:** Bun, TypeScript strict, Next.js 16, Tailwind v4, Biome, Better Auth, PostgreSQL en Neon con `pg`, ClickHouse Cloud por HTTPS y Vercel.
- **Motivo:** no documentado en detalle.
- **Alternativas consideradas:** ORM, segundo driver o librería de estado. No se agregan sin preguntar.
- **Consecuencia:** propuestas de nuevas dependencias van a `IDEAS.md` y requieren aprobación.
- **Estado:** activa. Fuente: `AGENTS.md`.

## D-03 · Reglas del kernel

- **Fecha:** 2026-12-12.
- **Decisión:** las reglas son las siguientes.
  - El dinero es COP entero en `bigint`.
  - Hay cuatro estados de dinero más `sin_respaldo`.
  - Todo pasa por `POST /api/actions/:actionId`, que acepta `simulate` y `commit`.
  - Hay un bloqueo `FOR UPDATE` del workspace.
  - El tope en pesos nunca se guarda: se recalcula con `estadoCupo`.
  - Las facturas son únicas por una restricción de la base.
  - `spine_events` es append-only y está encadenado por hash.
  - PostgreSQL decide. ClickHouse y la IA solo leen o aconsejan.
- **Motivo:** integridad del dinero y auditabilidad.
- **Alternativas consideradas:** no documentadas.
- **Consecuencia:** ninguna lane puede escribir dinero fuera del ejecutor.
- **Estado:** activa. Fuente: `AGENTS.md`.

## D-04 · Verificación de RUES y DIAN

- **Fecha:** 2026-12-12.
- **Decisión original, reemplazada por el [PR #25](https://github.com/broomva/control-vivo/pull/25).** Las consultas se simulaban y la interfaz lo indicaba.
- **Decisión vigente.** Con Croma configurado, una confirmación humana para una persona jurídica puede iniciar una consulta si hay cuota. El motor puede reutilizar evidencia vigente. Si la fuente falla, la verificación queda pendiente de revisión.
- **Simulación.** Se usa sin clave, en pruebas, en integración continua y cuando se selecciona expresamente, como en el escenario de demostración. La interfaz identifica la simulación. En ese modo, para la DIAN se valida solo el formato del CUFE.
- **Fuentes.** [Selección del verificador](../packages/kernel/src/verificaciones/puerto.ts), [permisos de red](../packages/kernel/src/ejecutor.ts) y [consulta y caché](../packages/kernel/src/verificaciones/consulta.ts).

## D-05 · Datos semilla ficticios

- **Fecha:** 2026-12-12.
- **Decisión:** las empresas, NIT y personas de la semilla son inventados. Ningún número aparece en la interfaz o el README si no lo calculó el sistema.
- **Motivo:** no documentado en detalle.
- **Alternativas consideradas:** no documentadas.
- **Consecuencia:** los datos reales del SECOP de la investigación externa no entran como semilla.
- **Estado:** activa. Fuente: `AGENTS.md`.

## D-06 · Protección de identidades en la investigación

- **Fecha:** 2026-12-12 19:20 COT.
- **Decisión:** los informes que identifican a terceros quedan fuera del repositorio. Solo se publican patrones generales y preguntas para revisión.
- **Motivo:** el repo es público durante el evento. Esos hallazgos son pistas, no pruebas, y nombran a terceros reales. Además D-05 exige semilla ficticia.
- **Alternativas consideradas:** subir los `.md` y CSV completos. Se descartó.
- **Consecuencia:** `IDEAS.md` recoge los patrones como posibles reglas sin nombres.
- **Estado:** activa. Si el equipo cambia la decisión, se marca como reemplazada.

## D-07 · Memoria persistente del proyecto en `MEMORY/`

- **Fecha:** 2026-12-12 19:20 COT.
- **Decisión:** se crean `MEMORY/` y seis archivos (este incluido) como fuente de continuidad entre sesiones y chats.
- **Motivo:** que cualquier sesión nueva retome sin que se le vuelva a explicar el contexto.
- **Alternativas consideradas:** memoria local de cada asistente. No se comparte con el equipo.
- **Consecuencia:** se entrega por PR desde `docs/memoria`. Que `AGENTS.md` apunte a `MEMORY/` lo decide el orquestador (ver `PENDING.md`).
- **Estado:** activa, a la espera de que se fusione el PR.
