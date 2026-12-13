# Agente siempre activo de Control Vivo (Vercel eve)

El agente de Control Vivo vive como un proyecto independiente de **Vercel `eve`** en `agente/` (fuera del workspace raíz de Bun para aislar sus dependencias y su versión de TypeScript). Opera 24/7 como cuenta de servicio bajo el rol `service_agent`.

## Principios de arquitectura

1. **Sin acceso directo a la base de datos.** El proyecto `agente/` no importa `pg` ni `@control-vivo/kernel`. Toda lectura pasa por `GET /api/lecturas/*` y toda escritura pasa por `POST /api/actions/:actionId`.
2. **Identidad exclusiva por token Bearer.** El cliente (`agente/agent/lib/cliente.ts`) envía únicamente `Authorization: Bearer ${CONTROL_VIVO_AGENTE_TOKEN}` y nunca cabeceras de rol ni de workspace. El servidor (`lib/sesion.ts`) valida ese token en tiempo constante contra `CONTROL_VIVO_AGENTE_TOKEN` (**mínimo 32 caracteres y sin espacios en blanco**) y asigna el rol `service_agent` junto con el espacio configurado en `CONTROL_VIVO_AGENTE_WORKSPACE`. Si falta `CONTROL_VIVO_AGENTE_TOKEN`, todas las herramientas fallan con `CONFIGURACION_FALTANTE` sin abrir conexiones ni exponer el token.
3. **Límites de rol sobre actos humanos.** El agente no debe firmar recibidos: `recibido.registrar` es un acto humano.
4. **Herramientas restringidas (`defaultTools: false`) y límites explícitos de costo.** Se desactivan las herramientas nativas de shell, archivos y navegación web de `eve` (`bash`, `read_file`, `write_file`, `edit_file`, `web_fetch`, `web_search`, `agent`). En `agente/agent/agent.ts` se fijan `limits.sessionTimeoutMs` (`30` minutos) y `limits.sessionUsage` (`100 000` tokens de entrada no cacheados o `16 000` tokens de salida por ventana). Además, el hook `agente/agent/hooks/guarda-y-limites.ts` impone un tope de pasos por turno en `model.requested` (`10` interactivo, `6` programado) y un prechequeo HTTP en `turn.started` que retira la ronda programada con `ctx.end(...)` **antes de cualquier llamada al modelo** cuando no hubo cambios desde el cursor de la última nota.
5. **Descubrimiento dinámico de acciones.** Ninguna acción de compras ni presupuesto está quemada en el código ni en las instrucciones: el agente llama a `leer_acciones` (`GET /api/lecturas/acciones`) para obtener en tiempo de ejecución los identificadores y esquemas JSON que su rol puede ejecutar.
6. **Simular antes de confirmar con llave de un solo uso generada en código.** `simular_accion` acepta únicamente `{ actionId, payload }` y genera en código la llave de simulación (`sim-<uuid>`). Solo los veredictos `permitido` y `revision` generan una `llaveConfirmacion` única ligada por huella SHA-256 canónica al `(actionId, payload)`. `confirmar_accion` rechaza cualquier confirmación sin simulación previa (`SIMULACION_REQUERIDA`), con payload alterado (`PAYLOAD_NO_COINCIDE`) o ya confirmada (`AUTORIZACION_CONSUMIDA`), admitiendo reutilización de la llave solo como reintento del mismo payload ante un fallo transitorio.
7. **Aprobación humana y guardas de ronda programada en código.** `confirmar_accion` declara una política de aprobación `eve` (`approval.request`):
   - En sesiones interactivas (`ctx.session.schedule === undefined`), exige `"user-approval"`.
   - En rondas programadas (`ctx.session.schedule !== undefined`), solo autoriza `agente.nota`, fija el origen a `origen:schedule:ronda-control`, deriva la llave de idempotencia de la marca temporal de la ocurrencia, acota el largo del resumen (`<= 500`) y limita en código a **una sola nota por ocurrencia**.
8. **Detección de cambios por cursor sin tabla nueva.** `agente.nota` (restringida exclusivamente al rol `service_agent`) acepta `{ resumen, referencias }` acotados y emite una alerta `aviso` (`AGENTE_NOTA`). La ronda lee `ultimaNotaAgente` desde `GET /api/lecturas/alertas?excluirCodigo=AGENTE_NOTA`, compara alertas operativas nuevas contra ese cursor (no contra el reloj local) y compara la huella de rubros congelados contra `estado:<hash>` en `referencias`, evitando ruido en rubros congelados sin cambios o en rondas retrasadas.
9. **Canal cerrado por defecto.** `agente/agent/channels/eve.ts` usa `auth: [vercelOidc(), localDev()]` — sin `placeholderAuth()` ni `none()`.

## Versiones verificadas

- **`eve` CLI / runtime**: `eve@1.11.0` bajo **Node v24.21.0** (`eve` requiere Node >= 24).
- **Modelo**: leído desde `process.env.CONTROL_VIVO_AGENTE_MODELO` (por defecto `claude-sonnet-5-5`) vía `eve/models/anthropic` (`ANTHROPIC_API_KEY`).

## Endpoints de lectura en la app Next.js (`app/api/lecturas/**`)

Todos usan `resolverSesion` (responden `401 SIN_SESION` sin sesión), exigen `workspace_id` coincidente en cada unión SQL, responden con `Cache-Control: no-store` y entregan montos COP enteros como texto (`string`):

| Ruta | Descripción | Parámetros |
|---|---|---|
| `GET /api/lecturas/tablero` | Cuadre por rubro recalculado con `leerTablero` desde `total_comprometido_cop`. | — |
| `GET /api/lecturas/alertas` | Alertas abiertas, `ultimaNotaAgente` (cursor de ronda) y exclusión por código (`AGENTE_NOTA`). | `?desde=<iso>&estado=abierta\|resuelta\|todas&excluirCodigo=<COD>&limite=1..200` |
| `GET /api/lecturas/pendientes` | Asignaciones en `apartada`/`contratada` y facturas en `registrada`/`en_revision`, aisladas por workspace. | — |
| `GET /api/lecturas/proveedores` | Proveedores inscritos con lista blanca de verificación (identidad empresarial y estado; sin representantes legales ni propietarios). | `?nit=<nit>&estado=precalificado\|nuevo_en_revision\|rechazado` |
| `GET /api/lecturas/acciones` | Acciones registradas en la ontología que el rol autenticado puede ejecutar, con su esquema JSON de entrada. | — |

## Herramientas del agente (`agente/agent/tools/`)

| Herramienta | Destino | Rol / Guarda |
|---|---|---|
| `leer_acciones` | `GET /api/lecturas/acciones` | Descubrimiento dinámico de acciones y esquemas |
| `leer_tablero` | `GET /api/lecturas/tablero` | Solo lectura; alimenta la huella de rubros congelados |
| `leer_alertas` | `GET /api/lecturas/alertas` | Excluye `AGENTE_NOTA` por defecto; calcula `evaluacionRonda` |
| `leer_pendientes` | `GET /api/lecturas/pendientes` | Solo lectura |
| `leer_proveedores` | `GET /api/lecturas/proveedores` | Solo lectura (verificación con lista blanca) |
| `simular_accion` | `POST /api/actions/:actionId` (`mode: "simulate"`) | Genera `llaveConfirmacion` de un solo uso si `permitido`/`revision` |
| `confirmar_accion` | `POST /api/actions/:actionId` (`mode: "commit"`) | Exige `llaveConfirmacion` válida + aprobación `eve`; consume en commit |

## Variables de entorno

### En `agente/` (local y proyecto Vercel del agente)

| Variable | Requerida | Propósito |
|---|---|---|
| `ANTHROPIC_API_KEY` | Sí | Credencial para `eve/models/anthropic`. |
| `CONTROL_VIVO_AGENTE_TOKEN` | Sí | Token Bearer enviado en `Authorization: Bearer` hacia Control Vivo; debe tener al menos 32 caracteres y ningún espacio en blanco. |
| `CONTROL_VIVO_URL` | Sí en producción (default local `http://127.0.0.1:3000`) | URL base de la aplicación Next.js de Control Vivo (también usada para construir enlaces públicos `/atlas` y autenticados `/mesa/...`). |
| `CONTROL_VIVO_AGENTE_MODELO` | Opcional (default `claude-sonnet-5-5`) | Identificador de modelo Anthropic usado por `agente/agent/agent.ts`. |
| `KAPSO_API_KEY` | Sí para WhatsApp | Clave de API enviada en la cabecera `X-API-Key` hacia Kapso (`POST /meta/whatsapp/v24.0/{phone_number_id}/messages`). |
| `KAPSO_WEBHOOK_SECRET` | Sí para WhatsApp | Secreto HMAC-SHA256 para validar la cabecera `X-Webhook-Signature` (hex sobre cuerpo crudo) en tiempo constante. |
| `KAPSO_PHONE_NUMBER_ID` | Sí para WhatsApp | Identificador del número de WhatsApp Cloud API en Kapso. |
| `CONTROL_VIVO_WA_HASH_KEY` | Sí para WhatsApp | Clave HMAC-SHA256 para anonimizar números telefónicos; el número crudo nunca llega a logs, estado de sesión, modelo ni Control Vivo. |
| `CONTROL_VIVO_WA_FUNCIONARIOS` | Opcional | Lista separada por comas `<hash64>:<rol>` que mapea hashes HMAC-SHA256 de funcionarios a roles (`coordinador`, `ordenador`, `aprobador`, `receptor`, `auditor`). Vinculación temporal de demostración; la vinculación durable vive como entidad de contacto auditada en el kernel. |

## Canal WhatsApp (Kapso v2)

- **Webhook a registrar en Kapso**: `POST https://<proyecto-agente>.vercel.app/eve/v1/whatsapp/webhook`
- **Eventos a suscribir**: `whatsapp.message.received` (formato v2; soporta sobres individuales y por lotes `batch: true`). Todo evento distinto o mensaje que no sea texto entrante se ignora devolviendo `200`.
- **Seguridad y privacidad**:
  - Firma validada con HMAC-SHA256 en tiempo constante (`X-Webhook-Signature`, hex sin prefijo sobre el cuerpo crudo exacto); sin firma válida responde `401`.
  - Deduplicación por `message.id` del proveedor (redelivery no dispara modelo ni mensajes salientes ni duplica alertas).
  - La dirección de conversación es `HMAC-SHA256(CONTROL_VIVO_WA_HASH_KEY, telefonoNormalizado)`. El número crudo permanece solo en memoria del proceso para el envío HTTP a Kapso y nunca entra en logs, estado de sesión, el modelo ni Control Vivo.
- **Control de acceso en código (`defineDynamic`)**:
  - **Público** (cualquier hash fuera de `CONTROL_VIVO_WA_FUNCIONARIOS`): únicamente dispone de `leer_atlas_publico` (`/datos/sismo/*.json` sin autenticación); todas las herramientas del espacio de trabajo devuelven `null`. Todos los enlaces públicos se construyen mediante una única función `enlacePublico(vista, params)` en `agente/agent/lib/enlaces.ts` (`/` con parámetros contextuales configurables en `PARAMETROS_VISTA_INICIO`, `/constancia/<actorId>`, `/constancia/<actorId>/seguimiento` y vistas de `/atlas`).
  - **Funcionario** (hash listado en `CONTROL_VIVO_WA_FUNCIONARIOS`): dispone de las herramientas de lectura del espacio de trabajo + `leer_atlas_publico` + `simular_accion`, pero **`confirmar_accion` queda deshabilitada (`null`) en WhatsApp**; los enlaces se construyen con `enlaceMesa(...)` apuntando a `/mesa/...` (con inicio de sesión).
  - **Personas naturales (Ley 1581 de 2012)**: nunca se exponen nombres ni documentos de personas naturales; un proveedor solo muestra nombre cuando la lectura lo marca como persona jurídica.
- **Entrega proactiva (ronda cada 10 min)**: cuando la ronda detecta cambios reales y confirma `agente.nota`, envía como máximo **1 mensaje por funcionario suscrito y por ronda** si está dentro de la ventana de servicio de **24 horas** de WhatsApp (haber escrito en las últimas 24h); fuera de ventana no envía nada y deja registro auditable `agente.mensaje` con `estadoEntrega: "fuera_de_ventana_24h"`. Sin cambios en la ronda, cero mensajes.
- **Trazabilidad (`agente.mensaje`)**: cada mensaje entrante o saliente se registra en `spine_events` mediante `POST /api/actions/agente.mensaje` (solo `service_agent`, idempotente por `idProveedor`, `destinatarioHash` hex de 64 caracteres) y aparece en `/mesa/alertas` con insignia `Mensaje · whatsapp`.
- **Límites elegidos para WhatsApp**:
  - Tasa por conversación (ventana deslizante de 10 minutos): **6 mensajes / 10 min** para público, **20 mensajes / 10 min** para funcionario.
  - Pasos máximos del modelo por turno (`model.requested`): **3 pasos** para WhatsApp público, **6 pasos** para WhatsApp funcionario, **6 pasos** para ronda programada, **10 pasos** para canal interno `eve`.
  - Tokens y tiempo de sesión: `sessionTimeoutMs = 30 min`, `sessionUsage = 100 000` tokens de entrada no cacheados o `16 000` de salida por ventana.
- **Documentación oficial de Kapso consultada**:
  - `https://docs.kapso.ai/docs/platform/webhooks/overview`
  - `https://docs.kapso.ai/docs/platform/webhooks/security`
  - `https://docs.kapso.ai/docs/platform/webhooks/advanced`
  - `https://docs.kapso.ai/docs/whatsapp/send-messages/text`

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
3. Levantar la app Next.js en la raíz (`bun run dev`, puerto `3000`) y el agente en otra terminal:
   ```sh
   set -a && source .env.local && set +a
   export CONTROL_VIVO_URL=http://127.0.0.1:3000
   export CONTROL_VIVO_AGENTE_TOKEN="<token-de-servicio>"
   cd agente && ./node_modules/.bin/eve dev --no-ui --port 2000
   ```

## Pasos de despliegue para el orquestador (no ejecutados en este carril)

El agente se despliega como un **proyecto de Vercel separado** apuntando al subdirectorio `agente/` (`eve` no se autodetecta como framework en Vercel; usa `"build": "eve build"`).

1. Crear o vincular un proyecto Vercel dedicado (`control-vivo-agente`) con Root Directory `agente` y Node.js `24.x`.
2. Configurar las variables de entorno en Vercel:
   - `ANTHROPIC_API_KEY`
   - `CONTROL_VIVO_URL`
   - `CONTROL_VIVO_AGENTE_TOKEN`
   - `CONTROL_VIVO_AGENTE_MODELO` (opcional)
3. Desde `agente/` con Node 24 activo:
   ```sh
   cd agente
   ./node_modules/.bin/eve link --non-interactive --project control-vivo-agente
   ./node_modules/.bin/eve deploy --non-interactive --yes
   ```
4. Verificar `GET /eve/v1/health` (`200`) y confirmar que `POST /eve/v1/session` sin credenciales responde `401` gracias a `vercelOidc()`.
