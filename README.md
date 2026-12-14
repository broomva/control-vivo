# Control Vivo

Control Vivo es una fuente única para seguir el dinero público y privado de una emergencia: comprueba si una compra cabe en el presupuesto antes de asignar recursos y exige factura y constancia de recibido antes de registrar un pago. Con entidades públicas emite la alerta para que actúe el órgano competente (Contraloría, Procuraduría, acción popular o medida cautelar, según el caso), sin bloquear sus pagos; las organizaciones privadas adheridas (fundaciones y empresas) se comprometen con los mismos parámetros (priorizar, respetar topes, pagar solo lo recibido y no pagar con alertas abiertas) para que sus donantes puedan seguir cada peso.

**Entrega para el jurado:** todos los enlaces y los seis pasos del recorrido guiado (5 min sugeridos) en una sola URL en [control-vivo.vercel.app/entrega](https://control-vivo.vercel.app/entrega) ([tabla y guía en el repositorio](docs/entrega/enlaces.md)).

## Consultar Control Vivo

| Entrada | Qué puede consultar |
| --- | --- |
| [Consultar por WhatsApp](https://control-vivo.vercel.app/#agente) | Pulse «Consultar por WhatsApp». Puede preguntar «¿Qué han contratado en Calima El Darién por el temblor?» y luego «¿Y ya lo pagaron?». El agente consulta el corte de SECOP II y conserva el contexto de la conversación. |
| [Vista ciudadana](https://control-vivo.vercel.app/vista) | Busca por proveedor, entidad, municipio o contrato. Consulta los montos, abre el expediente de SECOP II o [descarga el corte en OCDS](docs/datos-abiertos-ocds.md). |
| [Atlas de datos](https://control-vivo.vercel.app/atlas) | En **Flujo**, selecciona una fuente de financiación para seguir los recursos hasta lo facturado y pagado según SECOP II. **Territorio** y **Proveedores** permiten explorar el corte por municipio y por proveedor. |
| [Entrada a la Mesa de Control](https://control-vivo.vercel.app/mesa) | Requiere iniciar sesión. Para el jurado: cuenta de evaluación entregada aparte. |

Antes de enviar por WhatsApp, el servidor revisa el borrador, incluidas las cifras y los enlaces. Si la corrección tampoco pasa el control, el canal usa una plantilla. [Guarda de salida](apps/web/lib/agente/guarda-salida.ts) · [Prueba de conversación y respaldo](apps/agente/tests/whatsapp.test.ts).

La [guía del jurado](docs/entrega/criterios.md) enlaza cada criterio del reto con una pantalla y una prueba.

## Arquitectura

[Atlas de arquitectura](docs/arquitectura/atlas.html), documento técnico de la implementación.

```mermaid
flowchart LR
  SECOP["SECOP II y RUES<br/>datos.gov.co (Socrata)"]
  TVEC["Compras TVEC por ítem<br/>datos.gov.co (3hdv-smhz, rgxm-mmea)"]
  EXT["RUES, Procuraduría y DIAN<br/>Croma o verificador simulado"]

  ING["scripts/datos/<br/>extracción y saneamiento"]
  CORTE["apps/web/public/datos/sismo/<br/>corte JSON sin documentos personales"]
  CH["ClickHouse Cloud<br/>compras_items (ReplacingMergeTree)<br/>y vista bandas_precio"]

  PG["PostgreSQL + packages/kernel<br/>libro mayor, cupos, controles,<br/>alertas, precios_referencia y spine_events"]
  ONT["packages/ontology<br/>reglas puras sin I/O"]

  WEB["Vercel serverless: apps/web (Next.js 16)<br/>/, /atlas, /vista, /mesa,<br/>/entrega, /api/publico/ocds"]
  AG["Vercel serverless: apps/agente (eve)<br/>consulta, simula y pasa por guarda"]
  WA["WhatsApp vía Kapso"]

  SECOP --> ING --> CORTE --> WEB
  TVEC -->|"bun run db:precios"| CH -->|"copia transaccional"| PG
  EXT -->|"puerto.ts"| PG
  ONT --> PG
  ONT --> WEB
  ONT --> AG
  PG <-->|"POST /api/actions/[actionId]<br/>y /api/lecturas/*"| WEB
  AG <-->|"lecturas, simulate y<br/>guarda de salida"| WEB
  AG <-->|"webhook y envío"| WA
```

- **Vercel serverless (web y agente):** `apps/web` (Next.js 16) sirve las rutas públicas (`/`, `/atlas`, `/vista`, `/entrega`, `/api/publico/ocds`) y la Mesa autenticada (`/mesa` con Better Auth). `apps/agente` (Vercel `eve`) atiende WhatsApp vía Kapso sin conexión directa a la base: consulta `/api/lecturas/*` y `/api/agente/datos`, solo simula acciones en chat (se confirman en `/mesa/acciones`) y envía cada borrador por la guarda de salida del servidor (`apps/web/lib/agente/guarda-salida.ts`).
- **PostgreSQL como libro mayor del kernel (`packages/kernel`):** toda escritura entra por `apps/web/app/api/actions/[actionId]/route.ts` hacia `packages/kernel/src/ejecutor.ts` con las reglas puras de `packages/ontology`. Dentro de una transacción con bloqueo `SELECT ... FOR UPDATE`, PostgreSQL recalcula los cupos dinámicos en pesos enteros, valida sobrecosto, facturas y recibidos, y encadena cada decisión en `spine_events` con SHA-256.
- **Fuentes abiertas y verificaciones externas:** `scripts/datos/` extrae contratos, facturas, pagos y RUES desde SECOP II en datos.gov.co, omite documentos personales y publica el corte en `apps/web/public/datos/sismo/`. Las consultas puntuales de RUES, Procuraduría y DIAN pasan por `packages/kernel/src/verificaciones/puerto.ts` (vía Croma cuando existe `CROMA_API_KEY` o con verificador simulado explícito).

**Qué vive en ClickHouse Cloud y por qué (`packages/kernel/src/precios/clickhouse.ts`)**

- **Tabla `control_vivo.compras_items`** (`ENGINE = ReplacingMergeTree(cargado_en)`, `ORDER BY (dataset_id, fila_id, item_clave)`): almacena las filas históricas por ítem de la Tienda Virtual del Estado Colombiano (`3hdv-smhz`, enriquecidas con entidad y departamento de `rgxm-mmea` en datos.gov.co) con `precio_unitario_cop Int64` en pesos enteros y dimensiones `LowCardinality(String)`. La recarga (`packages/kernel/scripts/precios/cargar.ts`, comando `bun run db:precios`) corre por HTTPS con borrado síncrono por conjunto (`DELETE WHERE dataset_id = {dataset:String} SETTINGS mutations_sync = 2`), carga `INSERT ... FORMAT JSONEachRow` y compactación `OPTIMIZE TABLE ... FINAL`.
- **Vista `control_vivo.bandas_precio`:** calcula las bandas de referencia sobre `control_vivo.compras_items FINAL` agrupadas por `(dataset_id, item_clave, unidad)`. Una CTE inicial (`cercas`) calcula `quantileExact(0.25)` (`q1`) y `quantileExact(0.75)` (`q3`); la consulta principal descarta atípicos fuera de `[q1 - intDiv(3 * (q3 - q1), 2), q3 + intDiv(3 * (q3 - q1), 2)]` en aritmética entera y calcula cuantiles exactos sin interpolación (`quantileExact(0.25)` para `p25_cop`, `quantileExact(0.5)` para `mediana_cop`, `quantileExact(0.75)` para `p75_cop`), junto con `n`, `descartadas`, `desde` y `hasta`.
- **Separación analítica y resiliencia:** calcular percentiles exactos sobre el histórico columnar en ClickHouse evita recargar el libro mayor transaccional. `packages/kernel/src/precios/cargar.ts` lee `control_vivo.bandas_precio` (`SETTINGS output_format_json_quote_64bit_integers = 1`) y reemplaza `precios_referencia` en PostgreSQL dentro de una sola transacción. Durante una compra (`packages/kernel/src/handlers/presupuesto/asignaciones.ts`), el control nunca llama a ClickHouse ni a datos.gov.co: solo consulta `precios_referencia` (`packages/kernel/src/precios/lecturas.ts`), así que si ClickHouse no responde siguen vigentes las últimas bandas copiadas y cualquier artículo del catálogo sin banda suficiente abre la alerta `PRECIO_SIN_COMPARAR` de revisión.

**Stack técnico**

- **Monorepo y herramientas:** Bun (`bunfig.toml`, workspaces y pruebas), Turborepo (`turbo.json`), TypeScript y Biome (`biome.json`).
- **Web y autenticación (Vercel serverless):** Next.js 16 (`apps/web`), React 19, Tailwind CSS 4, D3 (`d3-force`), Zod 4 y Better Auth (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`).
- **Libro mayor y analítica:** PostgreSQL con `pg` (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `CONTROL_VIVO_SCHEMA`) en `packages/kernel` y ClickHouse Cloud por HTTPS (`CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`) en `packages/kernel/src/precios/clickhouse.ts`.
- **Agente y canal WhatsApp (Vercel serverless):** `eve` (`apps/agente`, Node 24) con Vercel AI SDK (`ai`), Kapso (`KAPSO_API_KEY`, `KAPSO_PHONE_NUMBER_ID`, `KAPSO_WEBHOOK_SECRET`, `CONTROL_VIVO_WA_HASH_KEY`) y credencial de servicio hacia la web (`CONTROL_VIVO_AGENTE_TOKEN`, `CONTROL_VIVO_AGENTE_WORKSPACE`, `CONTROL_VIVO_URL`).
- **Compuerta de cifras del agente:** cuando la regla literal de números detiene un borrador, Jev de TypeSafe (`TYPESAFE_API_KEY`, modelo opcional `CONTROL_VIVO_JUEZ_MODELO`, por defecto `jev-latest`) revisa cada cifra del borrador, marcada en su fragmento, en `apps/web/lib/agente/juez-cifras.ts`. Sin clave, el borrador sigue detenido.
- **Verificaciones externas:** adaptador unificado en `packages/kernel/src/verificaciones/puerto.ts` (Croma con `CROMA_API_KEY` o modo simulado con `CONTROL_VIVO_VERIFICADOR`).

Para revisar invariantes, puntos de entrada y cobertura de pruebas sin puntos ciegos, consulte el [índice para revisores y agentes](docs/INDICE-AGENTES.md) (`docs/INDICE-AGENTES.md`).

## Qué pasa con una compra

1. **Entra o sale presupuesto.** Cada aporte vigente de un actor cuenta para el total. El tope en pesos de cada rubro es su porcentaje de ese total, redondeado hacia abajo al peso. Lo usado es la suma de lo apartado, contratado y pagado. [Aportes y retiros](packages/kernel/src/handlers/presupuesto/compromisos.ts) · [Cálculo del cupo](packages/ontology/src/cupo.ts).
2. **Un retiro deja un rubro sobre el tope.** El disponible baja a cero. El exceso aparece como *sin respaldo*, se conserva lo ya asignado y se bloquean nuevas asignaciones. Un aporte o un traslado de porcentaje puede cubrir el faltante. El traslado entre rubros se hace en una acción que guarda los porcentajes anterior y nuevo, el motivo y el usuario. [Reasignación de topes](packages/kernel/src/handlers/presupuesto/topes.ts).
3. **Se inscribe el proveedor.** El registro sigue abierto después del plazo ordinario, con un máximo acumulado menor para quien llega tarde. La inscripción se rechaza si el dígito de verificación del NIT es inválido o si hay una coincidencia con la lista restrictiva simulada. Validar el dígito no acredita el RUT. La falta de experiencia o de beneficiarios finales declarados deja al proveedor en revisión. [Inscripción](packages/kernel/src/handlers/compras/proveedores.ts) · [Reglas](packages/ontology/src/verificaciones.ts).
4. **Se aparta el cupo.** El ordenador solicita la asignación. Si supera el disponible, el máximo del proveedor o el umbral de sobrecosto de un artículo con referencia, la regla bloquea antes de apartar dinero. Un proveedor rechazado tampoco pasa. Uno en revisión puede reservar cupo con alerta. Solo se compara el precio de artículos del catálogo. [Asignación](packages/kernel/src/handlers/presupuesto/asignaciones.ts) · [Referencias de precios](docs/precios-de-referencia.md).
5. **Se registra la factura.** Debe corresponder al proveedor contratado. Se bloquea si repite el CUFE o la combinación de emisor, número normalizado y tipo, o si el acumulado supera lo asignado. Una factura parecida queda en revisión y requiere resolución antes del pago. [Facturas](packages/kernel/src/handlers/compras/facturas.ts).
6. **Se registra el recibido.** Quien solicitó la asignación no puede aprobarla. Quien la solicitó o aprobó tampoco puede registrar la entrega. Sin recibido se levanta la alerta para que la entidad competente actúe (Contraloría, Procuraduría, acción popular o medida cautelar, según el caso). Las organizaciones privadas que se adhieren se comprometen a no pagar con una alerta abierta y a pagar solo lo recibido. Una entrega parcial habilita solo la proporción recibida y retiene el resto. La Mesa registra el pago en su base de datos. [Aprobación](packages/kernel/src/handlers/presupuesto/asignaciones.ts) · [Recibidos y pagos](packages/kernel/src/handlers/compras/entregas.ts).
7. **Se puede reconstruir la decisión.** Simular ejecuta las reglas y revierte la transacción. Al confirmar, el motor guarda la decisión y sus alertas, incluso si bloquea el intento. Cada evento incluye la huella del anterior. La Mesa recalcula la cadena para detectar alteraciones. [Ejecutor](packages/kernel/src/ejecutor.ts) · [Cadena de eventos](packages/kernel/src/espina.ts).

## Datos públicos y verificaciones

El Atlas usa contratos públicos de SECOP II firmados desde el sismo del 10 de agosto de 2026 cuyo objeto o descripción contiene «sismo» o «terremoto». El filtro textual admite falsos positivos. La fecha de corte, el filtro exacto y los totales se pueden consultar en los campos `corteDatos`, `filtro` y `totales` de [meta.json](apps/web/public/datos/sismo/meta.json). [Script de extracción](scripts/datos/sismo.ts). Las señales describen hechos de registros públicos y por sí solas no prueban una irregularidad.

El censo y la pobreza multidimensional del DANE aportan contexto por municipio. El municipio corresponde a la entidad contratante y puede diferir del lugar de entrega. Los nombres de entidades y proveedores se conservan tal como los publica SECOP II. [Fuentes, cruces y límites](docs/fuentes-de-datos.md).

**RUES y DIAN.** La portada identifica estas verificaciones como simuladas. La consulta simulada al RUES no comprueba la matrícula. La verificación simulada de DIAN revisa el formato del CUFE. Si hay una consulta real autorizada, la acción indica la fuente del resultado. [Portada](apps/web/components/landing/relato.tsx) · [Selector de fuentes](packages/kernel/src/verificaciones/puerto.ts) · [Comprobación de la factura](packages/kernel/src/handlers/compras/facturas.ts).

## Ejecutar en local

Desde la raíz del monorepo, usa Bun 1.4.2 (Node 24 para el agente) y prepara PostgreSQL local siguiendo [.env.example](.env.example). Copia la plantilla y configura en tu copia privada `DATABASE_URL`, `BETTER_AUTH_SECRET` y `BETTER_AUTH_URL` (la URL local de la aplicación). Puedes dejar vacía la clave de Croma para trabajar en simulación.

```sh
bun install
cp .env.example .env.local
# Configura las variables locales antes de migrar.
bun run db:migrate
bun run dev
```

El [escenario de pruebas](scripts/demo/escenario.ts) usa datos ficticios y queda fuera de las rutas públicas. La Vista ciudadana y el Atlas leen el corte publicado sin necesidad de sembrar la base.

Abre la dirección local que indica el servidor. Para verificar la instalación, ejecuta `bun run check`, `bun test` y `bun run build`. Las pruebas del motor crean esquemas temporales en PostgreSQL. [Comandos del proyecto](package.json) · [Verificación en CI](.github/workflows/ci.yml) · [Índice para agentes](docs/INDICE-AGENTES.md).

## Cómo trabajaron los agentes

[![Linaje de los agentes que construyeron Control Vivo](docs/media/linaje-agentes.png)](docs/media/linaje-agentes.mp4)

[Video de 68 segundos](docs/media/linaje-agentes.mp4). Un orquestador lanzó carriles de agentes (Codex, Claude y Gemini) en un equipo local, en varias máquinas en la nube y en un delegado en la nube. Cada carril trabajó en su propia rama y entregó pull requests. La regla era que otro proveedor revisara cada cambio antes de fusionarlo; no siempre se cumplió: en [docs/linaje/datos.js](docs/linaje/datos.js), los pull requests sin comentario de veredicto aparecen con `r: 0`. El video muestra quién lanzó a quién, la línea de tiempo de los pull requests fusionados del sábado 14:00 al domingo 13:00, la escala del enjambre (tokens y costo por proveedor) y el camino hasta el agente proactivo. Los tokens y su costo a precio de lista del video se midieron el domingo a las 13:50 con la primera versión de [docs/linaje/medir_uso.py](docs/linaje/medir_uso.py) sobre los registros de sesión del Mac y de gcp-1; Claude y Codex corrieron con suscripción, así que ese costo no es lo facturado. Esa versión sumaba el total acumulado de cada sesión de Codex aunque hubiera empezado antes de la ventana y lo atribuía al último modelo, así que la cifra de Codex del video está inflada. El script ya está corregido: ventana por evento, atribución por modelo y una sola regla para decidir qué sesión cuenta, igual en los tres proveedores y probada en [docs/linaje/test_medir_uso.py](docs/linaje/test_medir_uso.py). Con él, una re-medición parcial sobre los registros que siguen en disco da Claude 1.566 M de tokens (US$ 802) y Codex 307 M (US$ 191); los registros de Gemini de esa ventana ya no están y su cifra no se pudo repetir. Las cifras de GitHub (pull requests y comentarios de revisión) son datos estáticos en [docs/linaje/datos.js](docs/linaje/datos.js), extraídos el 13 de diciembre; no hay un script que los regenere. [Versión interactiva](docs/linaje/index.html): ábrala en el navegador desde una copia local del repositorio.

## Equipo J&C

Control Vivo se presentó al [reto Reconstrucción, planteado por el PNUD y SIGOB](https://hack.usecroma.com/retos/gasto-de-la-emergencia).
