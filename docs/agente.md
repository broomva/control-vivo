# Agente siempre activo de Control Vivo (Vercel eve)

El agente de Control Vivo vive como un proyecto independiente de **Vercel `eve`** en `agente/` (fuera del workspace raíz de Bun para aislar sus dependencias y su versión de TypeScript). Opera 24/7 como cuenta de servicio bajo el rol `service_agent`.

## Principios de arquitectura

1. **Sin acceso directo a la base de datos.** El proyecto `agente/` no importa `pg` ni `@control-vivo/kernel`. Toda lectura pasa por `GET /api/lecturas/*` y toda escritura pasa por `POST /api/actions/:actionId`, exactamente el mismo contrato que usan las personas en la Mesa de Control.
2. **Herramientas restringidas (`defaultTools: false`).** Se desactivan las herramientas nativas de shell, archivos y navegación web de `eve` (`bash`, `write_file`, `edit_file`, `web_fetch`, `web_search`, `agent`). El agente solo dispone de sus seis herramientas HTTP hacia Control Vivo.
3. **Simular antes de confirmar, forzado en código.** `simular_accion` guarda en estado durable de sesión (`defineState` en `agente/agent/lib/simulacion.ts`) la huella SHA-256 canónica de cada `(actionId, payload)` simulado y su veredicto. `confirmar_accion` rechaza en código (`SIMULACION_REQUERIDA` o `SIMULACION_BLOQUEADA`) cualquier intento de confirmar sin simulación previa no bloqueada del mismo payload.
4. **Aprobación humana en sesiones interactivas.** `confirmar_accion` declara una política de aprobación de `eve` (`approval.request`):
   - En sesiones interactivas (`ctx.session.schedule === undefined`), exige `"user-approval"` antes de ejecutar `mode: "commit"`.
   - En rondas programadas (`ctx.session.schedule !== undefined`), autoriza únicamente `agente.nota` y deniega cualquier otra acción.
5. **Canal cerrado por defecto.** `agente/agent/channels/eve.ts` usa `auth: [vercelOidc(), localDev()]` — sin `placeholderAuth()` ni `none()`.
6. **Acción auditable propia (`agente.nota`).** Definida en `packages/ontology/src/acciones/agente.ts` y manejada en `packages/kernel/src/handlers/agente.ts`. Registra rondas y hallazgos en `spine_events` encadenados por hash sin mover dinero ni crear alertas redundantes.

## Versiones verificadas en el probe

- **`eve` CLI / runtime**: `eve@1.11.0` (scaffold con `npx -y eve@latest init agente --non-interactive` bajo **Node v24.21.0**; `eve` requiere Node >= 24).
- **Modelo**: `anthropic("claude-sonnet-4-6")` vía `eve/models/anthropic` (usa `ANTHROPIC_API_KEY` directamente en local y en Vercel, evitando expiración local de tokens OIDC de AI Gateway).

## Endpoints de lectura en la app Next.js (`app/api/lecturas/**`)

Todos usan `resolverSesion` (mismo contrato de autenticación que `POST /api/actions/[actionId]`), responden con `Cache-Control: no-store` y entregan todos los montos en pesos colombianos enteros como texto (`string`):

| Ruta | Descripción | Parámetros |
|---|---|---|
| `GET /api/lecturas/tablero` | Cuadre por rubro recalculado con `leerTablero` desde `total_comprometido_cop`. | — |
| `GET /api/lecturas/alertas` | Alertas abiertas (por defecto), ordenadas de la más reciente a la más antigua. | `?desde=<iso>&estado=abierta\|resuelta\|todas&limite=1..200` |
| `GET /api/lecturas/pendientes` | Asignaciones en `apartada`/`contratada` con saldo por pagar y facturas en `registrada`/`en_revision`. | — |
| `GET /api/lecturas/proveedores` | Proveedores inscritos con estado de verificación simulada, tope máximo y monto comprometido. | `?nit=<nit>&estado=precalificado\|nuevo_en_revision\|rechazado` |

## Herramientas del agente (`agente/agent/tools/`)

| Herramienta | Destino | Rol / Guarda |
|---|---|---|
| `leer_tablero` | `GET /api/lecturas/tablero` | Solo lectura (`service_agent`) |
| `leer_alertas` | `GET /api/lecturas/alertas` | Solo lectura; soporta `desde` o `ultimosMinutos` |
| `leer_pendientes` | `GET /api/lecturas/pendientes` | Solo lectura |
| `leer_proveedores` | `GET /api/lecturas/proveedores` | Solo lectura; soporta `nit` y `estado` |
| `simular_accion` | `POST /api/actions/:actionId` (`mode: "simulate"`) | Registra huella canónica en estado de sesión |
| `confirmar_accion` | `POST /api/actions/:actionId` (`mode: "commit"`) | Exige simulación previa no bloqueada + aprobación `eve` |

## Ronda programada (`agente/agent/schedules/ronda-control.ts`)

- **Cadencia**: `*/10 * * * *` en zona horaria `America/Bogota`.
- **Comportamiento**: lee el tablero y las alertas abiertas de los últimos 10 minutos. Si no hay alertas nuevas ni rubros congelados o con saldo `sinRespaldoCop > 0`, termina en silencio sin escribir nada. Si detecta cambios relevantes, simula y confirma una única nota auditable `agente.nota` con llave de idempotencia por ventana de ronda. Nunca envía mensajes a personas.

## Variables de entorno

### En `agente/` (local y proyecto Vercel del agente)

| Variable | Requerida | Propósito |
|---|---|---|
| `ANTHROPIC_API_KEY` | Sí | Credencial para `anthropic("claude-sonnet-4-6")` vía `eve/models/anthropic`. |
| `CONTROL_VIVO_URL` | Sí en producción (default local `http://127.0.0.1:3000`) | URL base de la aplicación Next.js de Control Vivo. |
| `CONTROL_VIVO_WORKSPACE_ID` | Opcional | UUID del espacio de trabajo objetivo (enviado en `x-workspace-id`). |
| `CONTROL_VIVO_AGENT_TOKEN` | Opcional (para autenticación productiva) | Token de servicio enviado en `Authorization: Bearer` y `x-service-agent-token`. |

## Ejecución local

Requisitos: **Node >= 24** (`nvm use 24`) y **Bun**.

1. Instalar dependencias del agente (aislado de la raíz):
   ```sh
   cd agente && bun install
   ```
2. Verificar composición, tipos y compilación:
   ```sh
   cd agente
   ./node_modules/.bin/eve info --json
   bun run typecheck
   ./node_modules/.bin/eve build
   ```
3. Levantar la app Next.js en la raíz (`bun run dev`, puerto `3000`) y el agente en otra terminal (cargando las variables desde `.env.local` sin imprimirlas):
   ```sh
   set -a && source .env.local && set +a
   export CONTROL_VIVO_URL=http://127.0.0.1:3000
   cd agente && ./node_modules/.bin/eve dev --no-ui --port 2000
   ```
4. Probar una sesión desde código con `eve/client` (en modo local `localDev()` admite peticiones desde `127.0.0.1`).

## Pasos de despliegue para el orquestador (no ejecutados en este carril)

El agente se despliega como un **proyecto de Vercel separado** apuntando al subdirectorio `agente/` (ver notas de `eve-forge`: `eve` no se autodetecta como framework en Vercel, usa su script `"build": "eve build"`).

1. Crear o vincular un proyecto Vercel dedicado para el agente (por ejemplo `control-vivo-agente`) con Root Directory `agente` y Node.js `24.x`.
2. Configurar las variables de entorno en Vercel para ese proyecto:
   - `ANTHROPIC_API_KEY`
   - `CONTROL_VIVO_URL` (URL productiva de Control Vivo, sin barra final)
   - `CONTROL_VIVO_WORKSPACE_ID` (si aplica)
   - `CONTROL_VIVO_AGENT_TOKEN` (una vez activa la autenticación productiva de L3)
3. Desde `agente/` con Node 24 activo, ejecutar el despliegue mediante `eve`:
   ```sh
   cd agente
   ./node_modules/.bin/eve link --non-interactive --project control-vivo-agente
   ./node_modules/.bin/eve deploy --non-interactive --yes
   ```
4. Verificar en producción contra el alias productivo (`https://<proyecto>.vercel.app/eve/v1/health` debe responder `200`, y `/eve/v1/session` sin credenciales debe responder `401` gracias a `vercelOidc()`).
