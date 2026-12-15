# Agente siempre activo de Control Vivo (Vercel eve)

El agente de Control Vivo vive como un proyecto independiente de **Vercel `eve`** en `apps/agente/` (miembro del workspace de Bun, con su propia versión de TypeScript). Opera 24/7 como cuenta de servicio bajo el rol `service_agent`.

## Principios de arquitectura

1. **Sin acceso directo a la base de datos.** El proyecto `apps/agente/` no importa `pg` ni `@control-vivo/kernel`. Las lecturas pasan por las rutas HTTP de Control Vivo y toda escritura pasa por `POST /api/actions/:actionId`.
2. **Identidad exclusiva por token Bearer.** El cliente (`apps/agente/agent/lib/cliente.ts`) envía únicamente `Authorization: Bearer ${CONTROL_VIVO_AGENTE_TOKEN}` y nunca cabeceras de rol ni de workspace. El servidor (`apps/web/lib/sesion.ts`) valida ese token en tiempo constante contra `CONTROL_VIVO_AGENTE_TOKEN` (**mínimo 32 caracteres y sin espacios en blanco**) y asigna el rol `service_agent` junto con el espacio configurado en `CONTROL_VIVO_AGENTE_WORKSPACE`. Si falta `CONTROL_VIVO_AGENTE_TOKEN`, todas las herramientas fallan con `CONFIGURACION_FALTANTE` sin abrir conexiones ni exponer el token.
3. **Límites de rol sobre actos humanos.** El agente no debe firmar recibidos: `recibido.registrar` es un acto humano.
4. **Herramientas restringidas (`defaultTools: false`) y límites explícitos de costo.** Se desactivan las herramientas nativas de shell, archivos y navegación web de `eve` (`bash`, `read_file`, `write_file`, `edit_file`, `web_fetch`, `web_search`, `agent`). En `apps/agente/agent/agent.ts` se fijan `limits.sessionTimeoutMs` (`30` minutos) y `limits.sessionUsage` (`100 000` tokens de entrada no cacheados o `16 000` tokens de salida por ventana). Además, el hook `apps/agente/agent/hooks/guarda-y-limites.ts` impone un tope de pasos por turno en `model.requested` (`10` interactivo, `6` programado). La ronda se ejecuta en `turn.started` y termina con `ctx.end(...)` sin llamadas al modelo.
5. **Descubrimiento dinámico de acciones.** Ninguna acción de compras ni presupuesto está quemada en el código ni en las instrucciones: el agente llama a `leer_acciones` (`GET /api/lecturas/acciones`) para obtener en tiempo de ejecución los identificadores y esquemas JSON que su rol puede ejecutar.
6. **Simular antes de confirmar con llave de un solo uso generada en código.** `simular_accion` acepta únicamente `{ actionId, payload }` y genera en código la llave de simulación (`sim-<uuid>`). Solo los veredictos `permitido` y `revision` generan una `llaveConfirmacion` única ligada por huella SHA-256 canónica al `(actionId, payload)`. `confirmar_accion` rechaza cualquier confirmación sin simulación previa (`SIMULACION_REQUERIDA`), con payload alterado (`PAYLOAD_NO_COINCIDE`) o ya confirmada (`AUTORIZACION_CONSUMIDA`), admitiendo reutilización de la llave solo como reintento del mismo payload ante un fallo transitorio.
7. **Aprobación humana y guardas de ronda programada en código.** `confirmar_accion` declara una política de aprobación `eve` (`approval.request`):
   - En sesiones interactivas (`ctx.session.schedule === undefined`), exige `"user-approval"`.
   - En rondas programadas (`ctx.session.schedule !== undefined`), solo autoriza `agente.nota`, fija el origen a `origen:schedule:ronda-control`, deriva la llave de idempotencia de la marca temporal de la ocurrencia, acota el largo del resumen (`<= 500`) y limita en código a **una sola nota por ocurrencia**.
8. **Detección de cambios por cursor sin tabla nueva.** `agente.nota` (restringida exclusivamente al rol `service_agent`) acepta `{ resumen, referencias }` acotados y emite una alerta `aviso` (`AGENTE_NOTA`). La ronda lee `ultimaNotaAgente` desde `GET /api/lecturas/alertas?excluirCodigo=AGENTE_NOTA`, compara alertas operativas nuevas contra ese cursor (no contra el reloj local) y compara la huella de rubros congelados contra `estado:<hash>` en `referencias`, evitando ruido en rubros congelados sin cambios o en rondas retrasadas.
9. **Canal cerrado por defecto.** `apps/agente/agent/channels/eve.ts` usa `auth: [vercelOidc(), localDev()]` - sin `placeholderAuth()` ni `none()`.
10. **Visible en la Mesa.** El panel «Agente siempre activo» (`apps/web/components/mesa/agente-activo.tsx`) muestra la cadencia de la ronda (`RONDA_AGENTE_MINUTOS` en `@control-vivo/ontology`, la misma constante que fija el cron de `ronda-control.ts`), las últimas notas `agente.nota` del espacio de la sesión (`leerNotasAgente`, hora de Bogotá) y los canales: WhatsApp en vivo para la ciudadanía y avisos proactivos próximamente.

## Espacio operativo y fuentes

Configure **el mismo** `CONTROL_VIVO_AGENTE_WORKSPACE` en la web y en el agente. Use el UUID del espacio que recibió la reproducción de contratos reales de SECOP II mediante `db:reproducir`. El servidor decide el espacio del token. Con una credencial válida y un UUID ausente, inválido o del espacio sembrado, responde `503 WORKSPACE_AGENTE_NO_CONFIGURADO`. Un UUID inexistente produce `404 WORKSPACE_DESCONOCIDO` en el tablero y detiene la ronda. Sin espacio operativo local, el canal de WhatsApp reduce el alcance del funcionario a público. La admisión y la auditoría de mensajes siguen necesitando un espacio válido en la web.

Las herramientas ciudadanas y sus plantillas de respaldo usan el corte público de SECOP, las señales de RUES y las reglas publicadas. Los funcionarios pueden consultar el tablero operativo y las verificaciones, con historial aislado por espacio.

### Verificar un proveedor

1. Obtenga el `proveedorId` de los registros del espacio. Consulte primero `leer_verificaciones`. La lectura devuelve el último comprobante vigente por fuente, sin consumir créditos.
2. Para verificar, indique solo `proveedorId` y `fuente`. El kernel exige un NIT empresarial válido y una declaración jurídica sin contradicciones. En la reproducción v1 que dejó `tipoPersona` nulo, comprueba también el evento de inscripción del importador y su llave estable en ese espacio. La reproducción solo inscribe personas jurídicas de SECOP con registro de RUES.
3. Las fuentes por NIT son `rues`, `procuraduria` y `secop_sanciones`. Para `dian` se requiere la última factura del proveedor con CUFE válido en el espacio. El corte de SECOP no incluye CUFE. El puerto devuelve `NIT_NO_ADMITIDO` para `contraloria` sin transmitir documentos.
4. Cada consulta confirmada deja un evento `agente.verificar`, también cuando reutiliza la caché de 24 horas. Solo se presentan fuente, origen, fecha, estado y señales como matrícula activa, antecedentes, conteo de sanciones o coincidencia del emisor. Se omiten documentos, nombres de vinculados y datos de contacto. No cambia la habilitación del proveedor ni mueve dinero.

### Ronda silenciosa

Cada diez minutos la ronda compara las alertas abiertas y la huella de rubros congelados con la última nota. Excluye `AGENTE_NOTA` y `AGENTE_MENSAJE`. Con tablero y alertas disponibles, revisa proveedores aunque no haya cambios operativos. Simula y confirma como máximo una `agente.nota` si detecta cambios, obtiene resultados o encuentra un error nuevo de selección, consulta o cuota. Si solo se repite el error de la última nota, identificado por `error-ronda:<tipo>`, omite la nota y su alerta. Sin novedades tampoco escribe. Registra conteos, fuente, fecha y resultado de cada consulta y referencias `proveedor:<id>` y `alerta:<id>` cuando corresponda. Nunca envía mensajes.

`GET /api/agente/ronda` selecciona personas jurídicas en alertas abiertas o contratos reproducidos en revisión. Omite proveedores con un intento de Croma en las últimas 24 horas, incluso fallido, para evitar reintentos costosos. Ordena por gravedad, cantidad de alertas y monto. La ronda elige una fuente por proveedor entre las tres que admiten NIT, según créditos disponibles. Reserva cinco por fuente para funcionarios y se detiene sin saldo suficiente o ante un error de cuota o HTTP 429. El puerto mantiene el límite independiente de 100 solicitudes por fuente en 24 horas. La inactividad de Croma y la reserva baja solo se mencionan si ya hay una novedad que registrar.

### Configuración en la web

| Variable | Valor |
|---|---|
| `CONTROL_VIVO_AGENTE_WORKSPACE` | UUID operativo de la reproducción. |
| `CONTROL_VIVO_AGENTE_TOKEN` | Mismo secreto de servicio que en el agente, mínimo 32 caracteres sin espacios. |
| `FIRECRAWL_API_KEY` | Credencial de Firecrawl, solo en el servidor web. |
| `CROMA_API_KEY` | Secreto de Croma, solo en la web. |
| `CONTROL_VIVO_VERIFICADOR` | `croma` para consultas reales con la clave configurada. `simulado` desactiva la red. Las pruebas y CI usan respuestas locales. |
| `CONTROL_VIVO_URL_PUBLICA` | Origen HTTPS público para los enlaces de WhatsApp. |

## Versiones verificadas

- **`eve` CLI / runtime**: `eve@1.11.0` bajo **Node v24.21.0** (`eve` requiere Node >= 24).
- **Modelo**: leído desde `process.env.CONTROL_VIVO_AGENTE_MODELO` (por defecto `claude-sonnet-5-5`) vía `eve/models/anthropic` (`ANTHROPIC_API_KEY`).

## Endpoints de lectura en la app Next.js (`apps/web/app/api/lecturas/**`)

Todos usan `resolverSesion` (responden `401 SIN_SESION` sin sesión), exigen `workspace_id` coincidente en cada unión SQL, responden con `Cache-Control: no-store` y entregan montos COP enteros como texto (`string`):

| Ruta | Descripción | Parámetros |
|---|---|---|
| `GET /api/lecturas/tablero` | Cuadre por rubro recalculado con `leerTablero` desde `total_comprometido_cop`. | - |
| `GET /api/lecturas/alertas` | Alertas abiertas, `ultimaNotaAgente` (cursor de ronda) y exclusión por código (`AGENTE_NOTA`). | `?desde=<iso>&estado=abierta\|resuelta\|todas&excluirCodigo=<COD>&limite=1..200` |
| `GET /api/lecturas/pendientes` | Asignaciones en `apartada`/`contratada` y facturas en `registrada`/`en_revision`, aisladas por workspace. | - |
| `GET /api/lecturas/proveedores` | Proveedores inscritos con lista blanca de verificación (identidad empresarial y estado; sin representantes legales ni propietarios). | `?nit=<nit>&estado=precalificado\|nuevo_en_revision\|rechazado` |
| `GET /api/lecturas/acciones` | Acciones registradas en la ontología que el rol autenticado puede ejecutar, con su esquema JSON de entrada. | - |

## Herramientas del agente (`apps/agente/agent/tools/`)

| Herramienta | Destino | Rol / Guarda |
|---|---|---|
| `buscar_en_la_web` | `POST /api/agente/buscar` | WhatsApp público, funcionario y eve interno. Hasta dos búsquedas por turno. La entrada admite únicamente términos de búsqueda públicos. Cada resultado aporta título y URL. Las cifras requieren respaldo de las herramientas internas. |
| `leer_acciones` | `GET /api/lecturas/acciones` | Descubrimiento dinámico de acciones y esquemas |
| `leer_tablero` | `GET /api/lecturas/tablero` | Solo lectura; alimenta la huella de rubros congelados |
| `leer_alertas` | `GET /api/lecturas/alertas` | Excluye `AGENTE_NOTA` por defecto; calcula `evaluacionRonda` |
| `leer_pendientes` | `GET /api/lecturas/pendientes` | Solo lectura |
| `leer_proveedores` | `GET /api/lecturas/proveedores` | Solo lectura (verificación con lista blanca) |
| `leer_verificaciones` | `GET /api/actions/agente.verificar?proveedorId=<uuid>` | Funcionario o ronda, solo caché |
| `verificar_proveedor` | `POST /api/actions/agente.verificar` | Funcionario o ronda, consulta auditada con el token de servicio |
| `simular_accion` | `POST /api/actions/:actionId` (`mode: "simulate"`) | Genera `llaveConfirmacion` de un solo uso si `permitido`/`revision` |
| `confirmar_accion` | `POST /api/actions/:actionId` (`mode: "commit"`) | Exige `llaveConfirmacion` válida + aprobación `eve`; consume en commit |

## Variables de entorno

### En `apps/agente/` (local y proyecto Vercel del agente)

| Variable | Requerida | Propósito |
|---|---|---|
| `CONTROL_VIVO_AGENTE_WORKSPACE` | Sí | Mismo UUID operativo que en la web. |
| `CONTROL_VIVO_RONDA_MAX_VERIFICACIONES` | Opcional | Entero de 0 a 5, por defecto 2. Cero desactiva las consultas y solo registra cambios operativos. El máximo permite incluir cada comprobante en 500 caracteres. |
| `ANTHROPIC_API_KEY` | Sí | Credencial para `eve/models/anthropic`. |
| `CONTROL_VIVO_AGENTE_TOKEN` | Sí | Token Bearer enviado en `Authorization: Bearer` hacia Control Vivo; debe tener al menos 32 caracteres y ningún espacio en blanco. |
| `CONTROL_VIVO_URL` | Sí en producción (default local `http://127.0.0.1:3000`) | URL base de la aplicación Next.js de Control Vivo (usada también por `apps/agente/agent/lib/enlaces.ts` para enlaces públicos `/`, `/constancia/...`, `/atlas` y autenticados `/mesa/...`). |
| `CONTROL_VIVO_AGENTE_MODELO` | Opcional (default `claude-sonnet-5-5`) | Identificador de modelo Anthropic usado por `apps/agente/agent/agent.ts`. |
| `CONTROL_VIVO_AGENTE_MODELO_CLASIFICADOR` | Opcional (default `CONTROL_VIVO_AGENTE_MODELO`, luego `claude-sonnet-5-5`) | Modelo del clasificador de intención de WhatsApp (`apps/agente/agent/lib/clasificador.ts`). |
| `KAPSO_API_KEY` | Sí para WhatsApp | Clave de API enviada en la cabecera `X-API-Key` hacia Kapso (`POST /meta/whatsapp/v24.0/{phone_number_id}/messages`). |
| `KAPSO_WEBHOOK_SECRET` | Sí para WhatsApp | Secreto HMAC-SHA256 para validar la cabecera `X-Webhook-Signature` (hex sobre los bytes crudos del cuerpo HTTP) en tiempo constante. |
| `KAPSO_PHONE_NUMBER_ID` | Sí para WhatsApp | Identificador del número de WhatsApp Cloud API en Kapso (leído siempre del entorno). |
| `CONTROL_VIVO_WA_HASH_KEY` | Sí para WhatsApp | Clave HMAC-SHA256 para anonimizar números telefónicos; el número crudo nunca llega a logs, estado de sesión, modelo ni Control Vivo. |
| `CONTROL_VIVO_WA_FUNCIONARIOS` | Opcional | Lista separada por comas `<hash64>:<rol>` que mapea hashes HMAC-SHA256 de funcionarios a roles (`coordinador`, `ordenador`, `aprobador`, `receptor`, `auditor`). Vinculación temporal de demostración; la vinculación durable vive como entidad de contacto auditada en el kernel. |

## Canal WhatsApp (Kapso v2)

- **Arquitectura**: **agente conversacional siempre activo (`eve`) con aislamiento por persona y guarda de salida en el servidor**.
- **Webhook a registrar en Kapso**: `POST https://<proyecto-agente>.vercel.app/eve/v1/whatsapp/webhook`
- **Eventos a suscribir**: `whatsapp.message.received` (formato v2; soporta sobres individuales y por lotes `batch: true`). Todo evento distinto o mensaje que no sea texto entrante se ignora devolviendo `200`.
- **Sesión, identidad y memoria durable por persona, alcance y rol**:
  - Cada persona tiene su propia sesión durable de `eve` particionada por `<destinatarioHash>:<waScope>:<waRol>` y, para funcionarios, el sufijo `:<workspaceId>`, donde `destinatarioHash = HMAC-SHA256(CONTROL_VIVO_WA_HASH_KEY, telefonoNormalizado)`. El número crudo vive solo en memoria local para llamar a Kapso y nunca entra en BD, logs, sesión, memoria ni `spine_events`.
  - El canal (nunca el modelo) fija `auth.current` en `{ principalType: "user", authenticator: "kapso-whatsapp", principalId: destinatarioHash, attributes: { channel: "whatsapp", waScope, waRol, workspaceId } }` a partir de `resolverRolWhatsApp`.
  - **Memoria durable (`apps/agente/agent/memory/file.ts`, `fileMemory()` de `eve/memory/file`)**: un documento Markdown privado en Vercel Blob por ámbito `[workspaceId, waScope, waRol, byPrincipal(ctx)]` (y `null` para sesiones sin autenticación WhatsApp). Incluir alcance y rol en ambos evita filtraciones si un teléfono se retira de `CONTROL_VIVO_WA_FUNCIONARIOS` (degradación a público). Envuelta por `conGuardaPrivacidadMemoria` (`validarEntradaMemoria`), que valida en código cada escritura en `save_memory` con normalización NFKC + eliminación de caracteres invisibles + transliteración arábigo-índica y rechaza teléfonos, documentos (NIT/cédula), credenciales/tokens y códigos internos de rubro antes de persistir; el texto entrante también se sanea (`sanearTextoEntranteParaSesion`) antes de entrar al historial durable de la sesión.
- **Herramientas por alcance (leídas exclusivamente desde `auth`, nunca desde entrada del modelo)**:
  - **Público (`whatsapp_publico`)**: `consultar_resumen_publico`, `consultar_contratos_publicos`, `consultar_proveedores_publicos`, `consultar_municipios_publicos` y `consultar_reglas_publicas` sobre `GET /api/agente/datos?seccion=...` (detrás de `exigirAgente`, usando datos públicos reales de SECOP/RUES, `reglas.json`, `partePublica` y enlaces cerrados de `apps/web/lib/agente/enlaces.ts`). También dispone de `buscar_en_la_web` para referencias externas. Cero herramientas del espacio de trabajo.
  - **Funcionario (`whatsapp_funcionario`)**: además dispone de `leer_tablero`, `leer_alertas`, `leer_pendientes`, `leer_proveedores`, `leer_verificaciones`, `verificar_proveedor`, `leer_acciones` y `simular_accion` para su espacio de trabajo. Una simulación exitosa registra una autorización pendiente en el estado de sesión de `eve` (`estadoAgente`), pero **`confirmar_accion` está deshabilitada en código en WhatsApp** (`herramientaPermitidaParaAlcance`), por lo que nunca puede confirmarse desde el chat; tras simular comparte el enlace cerrado `/mesa/acciones` para confirmar en la Mesa.
- **Guarda de salida sensible al rol en el servidor antes de Kapso (`POST /api/agente/envio-conversacional`, `apps/web/lib/agente/guarda-salida.ts`)**:
  - Normaliza primero con NFKC, elimina caracteres invisibles/de ancho cero y translitera dígitos arábigo-índicos (`٠-٩`, `۰-۹`) a ASCII. Bloquea: (1) números de documento (NIT con o sin etiqueta, cédula) y teléfonos crudos (`+57 300 123 45 67`, etc.), (2) credenciales o cadenas tipo token (`sk-`, `ghp_`, `xox`, >=24 caracteres tipo llave, `clave:`, `token:`, `api key:`, `secret:`), (3) códigos internos de rubro en variantes de caja o separador (`AGU-01`, `agu-01`, `AGU_01`, `AGU 01`) para rol público (permitidos para roles de funcionario), (4) palabras y formas verbales acusatorias (`estafó`, `sospechoso`, `mafia`, `corrupto`) y referencias a «demo»/«demostración», (5) enlaces o dominios con cualquier TLD (`evil.site/x`) fuera de los 7 tipos cerrados sobre la URL base del producto y de las URLs exactas de la búsqueda del turno, y (6) cualquier cifra numérica de cualquier tamaño (`347`, `87 %`, montos) que no provenga de valores numéricos reales de las herramientas de este turno (sin respaldo falso por fechas; evidencia extraída sin estado desde `delivery.stream()` / hechos `call.settled`).
  - La nota de corrección nunca incrusta el texto bloqueado; solo indica los tipos de contenido detenidos. Ante una violación (`422 GUARDA_RECHAZADA`), el canal regenera **una sola vez**. Si vuelve a fallar (o ante error del modelo o presupuesto agotado), cae automáticamente al **respaldo de plantilla** (`clasificador.ts` + `POST /api/agente/envio`). Divide respuestas largas al límite legible de WhatsApp (`partirMensajeWhatsApp`).
- **Seguridad, privacidad, presupuesto y máquina de estados (`agente_mensajes`, migraciones `050` + `051`)**:
  - Firma validada con HMAC-SHA256 en tiempo constante sobre los bytes exactos del cuerpo HTTP (`request.arrayBuffer()`, cabecera `X-Webhook-Signature` hex sin prefijo) antes de decodificar UTF-8; sin firma válida responde `401`.
  - **Ventana de antigüedad entrante (24 horas + rechazo de futuro)**: cualquier mensaje sin marca temporal válida del proveedor (`timestamp` ausente o no numérico), con marca > 5 minutos en el futuro o > 24 horas en el pasado se registra directamente como terminal `fallido` (`intencion: "mensaje_antiguo"`) y no se responde. La cuota móvil de 10 minutos contabiliza únicamente mensajes aceptados (excluye `rechazado_limite` y `mensaje_antiguo`).
  - **Presupuesto diario (`CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO` = 200/día por espacio de trabajo y `CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO` = 25/día por conversación)**: se contabiliza **por turno de usuario** (una fila con `uso_modelo = true` por mensaje entrante en `agente_mensajes`), **no por llamada individual al modelo**, de modo que un solo número nunca pueda agotar el presupuesto diario de todo el espacio de trabajo.
  - **Estados durables en SQL CAS**: `recibido` → `en_proceso` (arrendamiento 90 s) → **`enviando`** (cuerpo, hash, enlaces y traza grabados en PostgreSQL **antes** de invocar a Kapso) → `respondido` (Kapso 2xx), `fallido` (Kapso 4xx o mensaje > 24 h previo a envío), **`entrega_incierta`** (Kapso 5xx, timeout/red o arrendamiento `enviando` expirado) o `rechazado_limite`. Un replay de idempotencia (`repetido: true`) se trata como duplicado.
  - **Nombres de las partes.** `partePublica` conserva el nombre de la fuente y omite documentos en el campo de nombre. Para los aportantes, `esPersonaJuridica` solo acepta los tipos `publico`, `ong` y `cooperante`. Un aportante `privado` puede ser una persona natural. Para los proveedores se exige una declaración explícita de persona jurídica sin contradicciones.
- **Control de acceso fail-closed (`apps/agente/agent/lib/permisos-sesion.ts`)**: `resolverAlcanceSesion` devuelve `denegado` (cero herramientas, cero pasos) si falta autenticador válido y no hay contexto `schedule`.
- **Entrega proactiva**: diferida a un PR propio (requiere registro durable de contacto oficial sin persistir teléfonos en claro).
- **Trazabilidad (`agente.mensaje`)**: cada mensaje se admite y cierra en `agente_mensajes` y `spine_events` mediante `POST /api/actions/agente.mensaje` (solo `service_agent`, `destinatarioHash` hex de 64 caracteres, sin texto libre) y aparece en `/mesa/alertas` con insignia `Mensaje · whatsapp`.
- **Límites elegidos para WhatsApp**:
  - Tasa durable por conversación en `agente_mensajes` (ventana deslizante de 10 minutos): **6 mensajes / 10 min** para público, **20 mensajes / 10 min** para funcionario, con **como máximo 1 aviso saliente de límite por remitente y ventana**.
  - Presupuesto diario por espacio de trabajo: **200 turnos de usuario / 24 h** (`CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO`, contado por turno de usuario, no por paso interno del modelo).
  - Pasos máximos del modelo por turno (`model.requested`): **5 pasos** para WhatsApp público, **6 pasos** para WhatsApp funcionario, **cero llamadas** en la ronda programada, **10 pasos** para canal interno `eve`.
  - Tokens y tiempo de sesión: `sessionTimeoutMs = 30 min`, `sessionUsage = 100 000` tokens de entrada no cacheados o `16 000` de salida por ventana.
- **Documentación oficial de Kapso consultada**:
  - `https://docs.kapso.ai/docs/platform/webhooks/overview`
  - `https://docs.kapso.ai/docs/platform/webhooks/security`
  - `https://docs.kapso.ai/docs/platform/webhooks/advanced`
  - `https://docs.kapso.ai/docs/whatsapp/send-messages/text`

## Ejecución local

Requisitos: **Node >= 24** (`nvm use 24`) y **Bun**.

1. Instalar las dependencias desde la raíz del repositorio:
   ```sh
   bun install
   ```
2. Verificar composición, tipos y compilación:
   ```sh
   cd apps/agente
   ./node_modules/.bin/eve info --json
   bun run typecheck
   ./node_modules/.bin/eve build
   ```
3. Levantar la app Next.js en la raíz (`bun run dev`, puerto `3000`) y el agente en otra terminal:
   ```sh
   set -a && source .env.local && set +a
   export CONTROL_VIVO_URL=http://127.0.0.1:3000
   export CONTROL_VIVO_AGENTE_TOKEN="<token-de-servicio>"
   cd apps/agente && ./node_modules/.bin/eve dev --no-ui --port 2000
   ```

## Pasos de despliegue para el orquestador (no ejecutados en este carril)

El agente se despliega como un **proyecto de Vercel separado** apuntando al subdirectorio `apps/agente/` (`eve` no se autodetecta como framework en Vercel; usa `"build": "eve build"`).

1. Crear o vincular un proyecto Vercel dedicado (`control-vivo-agente`) con Root Directory `apps/agente`, acceso a archivos externos a ese directorio y Node.js `24.x`.
2. Configurar las variables de entorno en Vercel:
   - `ANTHROPIC_API_KEY`
   - `CONTROL_VIVO_URL`
   - `CONTROL_VIVO_AGENTE_TOKEN`
   - `CONTROL_VIVO_AGENTE_WORKSPACE`
   - `CONTROL_VIVO_RONDA_MAX_VERIFICACIONES` (opcional)
   - `CONTROL_VIVO_AGENTE_MODELO` (opcional)
3. Desde `apps/agente/` con Node 24 activo:
   ```sh
   cd apps/agente
   ./node_modules/.bin/eve link --non-interactive --project control-vivo-agente
   ./node_modules/.bin/eve deploy --non-interactive --yes
   ```
4. Verificar `GET /eve/v1/health` (`200`) y confirmar que `POST /eve/v1/session` sin credenciales responde `401` gracias a `vercelOidc()`.

## Operación después del evento

- En la aplicación web, configurar `CRON_SECRET` como secreto de producción y volver a desplegar. Revisar cada media hora el estado HTTP de `/api/cron/corte` y el evento `secop.corte`. Investigar dos ejecuciones ausentes, cualquier error o un tope persistente. Cero filas nuevas puede ser una ejecución correcta.
- Para habilitar avisos, usar el mismo espacio operativo en web y agente. En el agente, configurar los roles aprobados en `CONTROL_VIVO_WA_FUNCIONARIOS`, los destinos autorizados en el secreto `CONTROL_VIVO_WA_DESTINOS` (números internacionales separados por comas) y el remitente en `KAPSO_PHONE_NUMBER_ID`. Solo después activar `CONTROL_VIVO_AVISOS_PROACTIVOS=1`. Sin coincidencia del HMAC, rol vigente y entrada de funcionario en las últimas 24 horas, no se envía. La ruta privada `/api/agente/ventanas` devuelve hashes y marcas del espacio del token. Los avisos no renuevan la ventana ni reservan turnos de modelo. El kernel admite hasta tres avisos por hora por destinatario, incluidos intentos fallidos. Un límite local menor solo rige por instancia.
- Revisar en los logs del agente `agente.wa.presupuesto` por usuario seudónimo. Usar el último valor de cada contador móvil de 24 horas. A partir del 80 % aparece `aviso` y al alcanzar el límite, `agotado`. Para bajar la cuota, cambiar los límites diarios en la web y desplegar. Un turno reservado puede terminar en plantilla sin gastar tokens.
- Sumar los eventos `agente.wa.consumo` por usuario y periodo, incluidas las correcciones. Separar entrada, salida y caché. Sumar solo los costos USD informados por el proveedor y contar aparte los valores nulos. Conciliar con la factura antes de ajustar las cuotas. Estos eventos de Eve no incluyen costos de Kapso, Croma, Jev ni infraestructura. Si faltan eventos, el costo es desconocido. Los límites duros son por turnos y tokens de sesión.
- En cada ronda con novedades, `agente.ronda.relevancia` resume cuántas alertas son materiales y cuántos destinatarios tienen interés, incluso si el envío está apagado. El agente descarta señales resueltas, internas o desconocidas y ordena por bloqueo, monto y fecha. Cruza cada señal con las responsabilidades del rol. Para restringir por persona, definir `CONTROL_VIVO_WA_INTERESES` como objeto JSON de HMAC a lista de temas (`cupo`, `compra`, `factura`, `entrega`, `pago`). Con ese filtro, una entrada ausente, vacía o inválida silencia a la persona. Sin filtro, decide por rol. Nunca concede acceso ni amplía competencias. Solo se considera una alerta por persona y ronda.

## Mesa personal

El [mapa de funciones y contrato](mesa-personal.md) detalla preferencias, archivos, Bash, aprendizaje, compromisos y límites. Los avisos personales requieren un seguimiento activo además de los permisos de entrega.
