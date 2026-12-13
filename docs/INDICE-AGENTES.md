# Índice del repositorio para revisores y agentes

Mapa técnico de Control Vivo para orientar revisiones de código, seguridad y reglas de negocio sin recorrer el repositorio a ciegas. Cada ruta listada aquí existe en el repositorio y la prueba `scripts/docs/indice.test.ts` verifica que este índice y `README.md` no acumulen rutas rotas.

## Mapa por área

### 1. `apps/web`

- **Propósito:** aplicación Next.js 16 (App Router) desplegada en Vercel. Sirve la portada pública (`/`), el Atlas (`/atlas`), la Vista ciudadana (`/vista`), la página de entrega (`/entrega`), la descarga abierta en OCDS (`/api/publico/ocds`), el acceso (`/entrar`), la Mesa de Control autenticada (`/mesa`), la única ruta HTTP de escritura (`/api/actions/[actionId]`), las lecturas (`/api/lecturas/*`) y el puente del agente con guarda de salida (`/api/agente/*`).
- **Puntos de entrada:**
  - `apps/web/app/page.tsx`, `apps/web/app/atlas/page.tsx`, `apps/web/app/vista/page.tsx`, `apps/web/app/entrega/page.tsx`, `apps/web/app/entrar/page.tsx`
  - `apps/web/app/mesa/layout.tsx`, `apps/web/app/mesa/page.tsx`, `apps/web/app/mesa/acciones/page.tsx`, `apps/web/app/mesa/alertas/page.tsx`, `apps/web/app/mesa/atlas/page.tsx`, `apps/web/app/mesa/espina/page.tsx`
  - `apps/web/app/api/actions/[actionId]/route.ts`, `apps/web/app/api/actions/agente.verificar/route.ts`
  - `apps/web/app/api/publico/ocds/route.ts`, `apps/web/app/api/auth/[...all]/route.ts`
  - `apps/web/app/api/lecturas/tablero/route.ts`, `apps/web/app/api/lecturas/alertas/route.ts`, `apps/web/app/api/lecturas/pendientes/route.ts`, `apps/web/app/api/lecturas/proveedores/route.ts`, `apps/web/app/api/lecturas/acciones/route.ts`, `apps/web/app/api/lecturas/flujo/route.ts`
  - `apps/web/app/api/agente/datos/route.ts`, `apps/web/app/api/agente/envio-conversacional/route.ts`, `apps/web/app/api/agente/envio/route.ts`, `apps/web/app/api/agente/catalogo/route.ts`, `apps/web/app/api/agente/ronda/route.ts`
  - `apps/web/lib/auth.ts`, `apps/web/lib/sesion.ts`, `apps/web/lib/agente/guarda-salida.ts`, `apps/web/lib/agente/evidencia-numerica.ts`, `apps/web/next.config.ts`
- **Invariantes que viven aquí:**
  - Toda escritura entra por `apps/web/app/api/actions/[actionId]/route.ts` con sesión resuelta en el servidor (`apps/web/lib/sesion.ts`); el rol y el `workspaceId` nunca se leen de la petición.
  - La guarda de salida en `apps/web/lib/agente/guarda-salida.ts` y `apps/web/lib/agente/evidencia-numerica.ts` corre en el servidor antes de responder por WhatsApp: bloquea números de documento (NIT, cédulas), teléfonos, credenciales, códigos internos de rubro en sesiones públicas, lenguaje acusatorio, enlaces fuera del catálogo cerrado y cualquier cifra sin respaldo numérico en los resultados de herramientas del turno.
  - Las salidas públicas (`/vista`, `/atlas`, `/api/publico/ocds`) omiten números de documento de personas naturales y aplican cabeceras de seguridad definidas en `apps/web/next.config.ts`.
- **Pruebas que las hacen cumplir:**
  - `apps/web/lib/agente/guarda-salida.test.ts`
  - `apps/web/lib/agente/guarda-tablero.test.ts`
  - `apps/web/lib/agente/agente.test.ts`
  - `apps/web/lib/agente/calima.test.ts`
  - `apps/web/app/api/agente/agente.test.ts`
  - `apps/web/app/api/agente/envio/route.test.ts`
  - `apps/web/app/api/actions/agente.verificar/route.test.ts`
  - `apps/web/app/api/lecturas/lecturas.test.ts`
  - `apps/web/app/api/publico/ocds/route.test.ts`
  - `apps/web/lib/acceso.test.ts`, `apps/web/lib/sesion.test.ts`, `apps/web/lib/acciones.test.ts`, `apps/web/lib/idempotencia.test.ts`
  - `apps/web/lib/atlas/privacidad.test.ts`, `apps/web/tests/seguridad.test.ts`, `apps/web/tests/enlaces-seguros.test.ts`

### 2. `apps/agente`

- **Propósito:** agente conversacional construido con `eve` (Node 24) que atiende WhatsApp por medio de Kapso y ejecuta la ronda programada de vigilancia (`apps/agente/agent/schedules/ronda-control.ts`) sin acceso directo a PostgreSQL.
- **Puntos de entrada:**
  - `apps/agente/agent/agent.ts` y `apps/agente/agent/instructions.md`
  - `apps/agente/agent/channels/whatsapp.ts` y `apps/agente/agent/channels/eve.ts`
  - `apps/agente/agent/hooks/guarda-y-limites.ts`
  - `apps/agente/agent/schedules/ronda-control.ts`
  - `apps/agente/agent/memory/file.ts`
  - `apps/agente/agent/lib/cliente.ts`, `apps/agente/agent/lib/permisos-sesion.ts`, `apps/agente/agent/lib/simulacion.ts`, `apps/agente/agent/lib/memoria-privacidad.ts`, `apps/agente/agent/lib/whatsapp.ts`, `apps/agente/agent/lib/ronda.ts`
  - Herramientas en `apps/agente/agent/tools/simular_accion.ts`, `apps/agente/agent/tools/confirmar_accion.ts`, `apps/agente/agent/tools/verificar_proveedor.ts`, `apps/agente/agent/tools/leer_tablero.ts`, `apps/agente/agent/tools/leer_alertas.ts`, `apps/agente/agent/tools/consultar_contratos_publicos.ts`
- **Invariantes que viven aquí:**
  - El agente nunca importa ni consulta PostgreSQL: solo llama a la API HTTP de `apps/web` por `apps/agente/agent/lib/cliente.ts`.
  - Lectura más simulación en chat, confirmación solo en la Mesa: en WhatsApp el agente solo puede simular con `apps/agente/agent/tools/simular_accion.ts` (`mode: "simulate"`) y remitir al funcionario a `/mesa/acciones`. La herramienta `apps/agente/agent/tools/confirmar_accion.ts` exige `llaveConfirmacion` de un solo uso (anti-replay) generada en `apps/agente/agent/lib/simulacion.ts` y en rondas programadas solo admite una `agente.nota` por corrida.
  - Aislamiento de sesiones y privacidad en memoria durable: `apps/agente/agent/memory/file.ts` y `apps/agente/agent/lib/memoria-privacidad.ts` aíslan el ámbito por espacio, alcance, rol y hash de remitente (`CONTROL_VIVO_WA_HASH_KEY`) y redactan teléfonos, documentos y tokens antes de persistir.
  - Verificación de firma de webhook de Kapso (`KAPSO_WEBHOOK_SECRET`), límite diario del modelo y respaldo automático a plantillas del servidor (`POST /api/agente/envio`) si falla el modelo o la guarda rechaza el borrador.
- **Pruebas que las hacen cumplir:**
  - `apps/agente/tests/whatsapp.test.ts`
  - `apps/agente/tests/reglas.test.ts`
  - `apps/agente/tests/funcionario.test.ts`
  - `apps/agente/tests/verificaciones.test.ts`

### 3. `packages/kernel`

- **Propósito:** capa transaccional sobre PostgreSQL (`pg`). Contiene el único ejecutor de acciones, la bitácora encadenada (`spine_events`), todos los manejadores de presupuesto y compras, la carga y caché de precios de referencia desde ClickHouse Cloud, el puerto de verificaciones externas (RUES, DIAN, Procuraduría) y las lecturas operativas.
- **Puntos de entrada:**
  - `packages/kernel/src/index.ts`, `packages/kernel/src/db.ts`, `packages/kernel/src/ejecutor.ts`, `packages/kernel/src/espina.ts`, `packages/kernel/src/tablero.ts`, `packages/kernel/src/migraciones.ts`
  - Manejadores de presupuesto y necesidades: `packages/kernel/src/handlers/presupuesto/compromisos.ts`, `packages/kernel/src/handlers/presupuesto/topes.ts`, `packages/kernel/src/handlers/presupuesto/asignaciones.ts`, `packages/kernel/src/handlers/necesidades.ts`
  - Manejadores de compras y agente: `packages/kernel/src/handlers/compras/proveedores.ts`, `packages/kernel/src/handlers/compras/facturas.ts`, `packages/kernel/src/handlers/compras/entregas.ts`, `packages/kernel/src/handlers/compras/secop.ts`, `packages/kernel/src/handlers/agente.ts`, `packages/kernel/src/handlers/verificar-agente.ts`
  - Precios de referencia y ClickHouse: `packages/kernel/src/precios/clickhouse.ts`, `packages/kernel/src/precios/cargar.ts`, `packages/kernel/src/precios/lecturas.ts`, `packages/kernel/src/precios/catalogo.ts`, `packages/kernel/src/precios/descripciones.ts`, `packages/kernel/scripts/precios/cargar.ts`
  - Verificaciones externas: `packages/kernel/src/verificaciones/puerto.ts`, `packages/kernel/src/verificaciones/consulta.ts`, `packages/kernel/src/verificaciones/cuota.ts`, `packages/kernel/src/verificaciones/agente.ts`
  - Lecturas operativas y abiertas: `packages/kernel/src/lecturas/presupuesto.ts`, `packages/kernel/src/lecturas/compras.ts`, `packages/kernel/src/lecturas/flujo.ts`, `packages/kernel/src/lecturas/ocds.ts`, `packages/kernel/src/lecturas/vista.ts`, `packages/kernel/src/lecturas/agente.ts`, `packages/kernel/src/lecturas/constancia.ts`
- **Invariantes que viven aquí:**
  - **Dinero y cupo en concurrencia:** `packages/kernel/src/ejecutor.ts` abre transacción, bloquea la fila del workspace con `SELECT ... FOR UPDATE`, aplica idempotencia (`idempotency_keys`), revierte todo en `mode: "simulate"` y encadena cada confirmación o bloqueo en `spine_events` con SHA-256 (`packages/kernel/src/espina.ts`).
  - **Sin recibido no hay pago y segregación de funciones:** `packages/kernel/src/handlers/compras/entregas.ts` exige que quien registra el recibido no haya solicitado ni aprobado la asignación, bloquea `pago.girar` sin recibido y limita cada giro a la proporción efectivamente recibida.
  - **Facturas únicas y sobrecosto desde PostgreSQL:** `packages/kernel/src/handlers/compras/facturas.ts` impide duplicar CUFE o identidad normalizada de factura y respeta `facturado <= asignado`. `packages/kernel/src/handlers/presupuesto/asignaciones.ts` evalúa sobrecosto leyendo solo `precios_referencia` en PostgreSQL (`packages/kernel/src/precios/lecturas.ts`), nunca ClickHouse en línea.
  - **Privacidad en lecturas:** las lecturas en `packages/kernel/src/lecturas/vista.ts`, `packages/kernel/src/lecturas/ocds.ts` y `packages/kernel/src/lecturas/compras.ts` aplican `partePublica` de `packages/ontology/src/privacidad.ts` y no exponen documentos de personas naturales en salidas abiertas.
- **Pruebas que las hacen cumplir:**
  - `packages/kernel/src/ejecutor.test.ts`, `packages/kernel/src/migraciones.test.ts`
  - `packages/kernel/src/handlers/presupuesto/presupuesto.test.ts`, `packages/kernel/src/handlers/presupuesto/asignaciones.trampas.test.ts`, `packages/kernel/src/handlers/presupuesto/concurrencia.trampas.test.ts`
  - `packages/kernel/src/handlers/presupuesto/asignaciones.precios.test.ts`, `packages/kernel/src/handlers/presupuesto/asignaciones.precios.propiedad.test.ts`, `packages/kernel/src/handlers/presupuesto/precios.trampas.test.ts`
  - `packages/kernel/src/handlers/compras/compras.test.ts`, `packages/kernel/src/handlers/compras/recibido.trampas.test.ts`, `packages/kernel/src/handlers/compras/facturas.trampas.test.ts`, `packages/kernel/src/handlers/compras/lista.trampas.test.ts`, `packages/kernel/src/handlers/compras/secop.test.ts`
  - `packages/kernel/src/handlers/agente.test.ts`, `packages/kernel/src/handlers/necesidades.test.ts`
  - `packages/kernel/src/precios/clickhouse.test.ts`, `packages/kernel/src/precios/precios.test.ts`, `packages/kernel/scripts/precios/fuente.test.ts`, `packages/kernel/scripts/precios/migraciones.test.ts`
  - `packages/kernel/src/verificaciones/verificaciones.test.ts`, `packages/kernel/src/verificaciones/agente.test.ts`
  - `packages/kernel/src/lecturas/vista.test.ts`, `packages/kernel/src/lecturas/ocds.test.ts`, `packages/kernel/src/lecturas/flujo.test.ts`, `packages/kernel/src/lecturas/flujo.seq.test.ts`, `packages/kernel/src/lecturas/facturado.test.ts`, `packages/kernel/src/lecturas/metrica.test.ts`

### 4. `packages/ontology`

- **Propósito:** contrato declarativo y puro (sin I/O, sin red, sin base de datos) compartido por `packages/kernel`, `apps/web`, `apps/agente` y `scripts/datos`.
- **Puntos de entrada:**
  - `packages/ontology/src/index.ts` (roles, perfiles, niveles de alerta y exportaciones raíz)
  - `packages/ontology/src/dinero.ts`, `packages/ontology/src/cupo.ts`, `packages/ontology/src/cascada.ts`, `packages/ontology/src/tablero.ts`
  - `packages/ontology/src/privacidad.ts`, `packages/ontology/src/precios.ts`, `packages/ontology/src/verificaciones.ts`, `packages/ontology/src/digitos.ts`
  - `packages/ontology/src/datos/divipola.ts` y `packages/ontology/src/datos/divipola.json`
  - Registro único de acciones: `packages/ontology/src/acciones/index.ts`, `packages/ontology/src/acciones/contrato.ts`, `packages/ontology/src/acciones/presupuesto.ts`, `packages/ontology/src/acciones/compras.ts`, `packages/ontology/src/acciones/necesidades.ts`, `packages/ontology/src/acciones/agente.ts`, `packages/ontology/src/acciones/sistema.ts`
- **Invariantes que viven aquí:**
  - Todo monto es `bigint` en pesos colombianos enteros (`packages/ontology/src/dinero.ts`), sin punto flotante.
  - El cupo dinámico se calcula en puntos básicos (`BPS_TOTAL = 10000`, `floor(total * bps / 10000)`) sin almacenar topes en pesos (`packages/ontology/src/cupo.ts`), y el retiro calcula `sin_respaldo` y propuestas de rescate ordenadas por urgencia (`packages/ontology/src/cascada.ts`).
  - Privacidad canónica de partes (`esPersonaJuridica`, `partePublica` en `packages/ontology/src/privacidad.ts`): no sustituye nombres por números de documento ni inventa carácter jurídico cuando hay marcadores contradictorios.
  - Política de precios de referencia (`MIN_FILAS_REFERENCIA = 30`, umbrales de revisión y bloqueo en `packages/ontology/src/precios.ts`) y reglas puras de NIT, CUFE, similitud de facturas y `pagableDeFactura` (`packages/ontology/src/verificaciones.ts`, `packages/ontology/src/cascada.ts`).
- **Pruebas que las hacen cumplir:**
  - `packages/ontology/src/cupo.test.ts`
  - `packages/ontology/src/cascada.test.ts`, `packages/ontology/src/cascada.trampas.test.ts`
  - `packages/ontology/src/privacidad.test.ts`
  - `packages/ontology/src/precios.test.ts`
  - `packages/ontology/src/verificaciones.test.ts`
  - `packages/ontology/src/datos/divipola.test.ts`

### 5. `scripts/datos`

- **Propósito:** extracción reproducible de contratos, facturas, pagos, adiciones, sanciones, competencia y contexto DANE desde `datos.gov.co` (SECOP II y RUES), transformación, saneamiento de privacidad y publicación atómica hacia `apps/web/public/datos/sismo/`.
- **Puntos de entrada:**
  - `scripts/datos/sismo.ts`, `scripts/datos/transformar.ts`, `scripts/datos/socrata.ts`, `scripts/datos/publicar.ts`, `scripts/datos/fuentes.ts`, `scripts/datos/rubros.ts`
  - `scripts/datos/ejecucion.ts`, `scripts/datos/sanciones.ts`, `scripts/datos/reglas-sobre-reales.ts`, `scripts/datos/reproducir.ts`, `scripts/datos/necesidad.ts`
  - `scripts/datos/adiciones.ts`, `scripts/datos/competencia.ts`, `scripts/datos/inversion.ts`, `scripts/datos/medir-publicacion.ts`, `scripts/datos/sondear-croma.ts`
- **Invariantes que viven aquí:**
  - Solo los NIT de personas jurídicas acreditadas pasan a las consultas de enriquecimiento (`scripts/datos/sismo.ts`); los nombres públicos pasan por `partePublica` (`scripts/datos/transformar.ts`) y no se publican cédulas ni documentos personales en `apps/web/public/datos/sismo/`.
  - Publicación atómica mediante carpeta de staging (`scripts/datos/publicar.ts`) y registro de trazabilidad del corte en `apps/web/public/datos/sismo/meta.json` y `apps/web/public/datos/sismo/reproduccion.json`.
- **Pruebas que las hacen cumplir:**
  - `scripts/datos/transformar.test.ts`
  - `scripts/datos/publicar.test.ts`
  - `scripts/datos/reproducir.test.ts`
  - `scripts/datos/reglas-sobre-reales.test.ts`
  - `scripts/datos/necesidad.test.ts`
  - `scripts/datos/ampliadas.test.ts`
  - `scripts/datos/sismo.test.ts`
  - `scripts/datos/socrata.test.ts`

### 6. `packages/kernel/migrations`

- **Propósito:** modelo de datos en PostgreSQL expresado en 14 migraciones SQL ordenadas de `001` a `062` (sin ORM). Leerlas en orden da la foto exacta del esquema y las restricciones aplicadas en base de datos.
- **Puntos de entrada (en orden):**
  - `packages/kernel/migrations/001_base.sql` (tablas base: `workspaces`, `actores`, `compromisos_presupuesto`, `rubros`, `cambios_tope`, `proveedores`, `asignaciones`, `facturas`, `recibidos`, `pagos`, `spine_events`, `alertas`, `idempotency_keys`)
  - `packages/kernel/migrations/010_necesidades.sql`
  - `packages/kernel/migrations/020_cufe.sql`, `packages/kernel/migrations/021_identidad_factura.sql`, `packages/kernel/migrations/022_lista_restrictiva.sql`, `packages/kernel/migrations/023_verificaciones_externas.sql`
  - `packages/kernel/migrations/030_auth.sql`, `packages/kernel/migrations/031_auth_cuenta_unica.sql`
  - `packages/kernel/migrations/040_precios_referencia.sql`
  - `packages/kernel/migrations/050_agente_mensajes.sql`, `packages/kernel/migrations/051_agente_mensajes_estado.sql`
  - `packages/kernel/migrations/060_acceso_real.sql`, `packages/kernel/migrations/061_reproduccion_contratos.sql`, `packages/kernel/migrations/062_secop_facturas_pagos.sql`
  - Ejecutor de migraciones: `packages/kernel/src/migraciones.ts` y `packages/kernel/scripts/migrate.ts`
- **Invariantes que viven aquí:**
  - Unicidad de CUFE sin distinguir mayúsculas (`packages/kernel/migrations/020_cufe.sql`) y unicidad normalizada de factura por `(workspace_id, nit, numero, tipo)` (`packages/kernel/migrations/021_identidad_factura.sql`) aplicadas por índices únicos de PostgreSQL.
  - Montos en columnas `bigint`, claves de idempotencia por workspace y tabla `precios_referencia` desacoplada de ClickHouse (`packages/kernel/migrations/040_precios_referencia.sql`).
  - Migraciones aditivas: `packages/kernel/migrations/001_base.sql` no se edita; cada cambio añade un archivo numerado.
- **Pruebas que las hacen cumplir:**
  - `packages/kernel/src/migraciones.test.ts` y `packages/kernel/src/ejecutor.test.ts` (aplican todas las migraciones en un esquema temporal vía `packages/kernel/src/pruebas.ts`)
  - `packages/kernel/src/handlers/compras/facturas.trampas.test.ts`
  - `packages/kernel/scripts/precios/migraciones.test.ts`

### 7. Pruebas (`*.test.ts`, `*.test.tsx`, `apps/web/tests`, `apps/agente/tests`, `scripts/docs/indice.test.ts`)

- **Propósito:** verificación automatizada en tres planos: reglas puras en `packages/ontology`, pruebas de integración y concurrencia contra PostgreSQL real en esquemas desechables (`packages/kernel/src/pruebas.ts`, preload en `packages/kernel/src/env-pruebas.ts` configurado en `bunfig.toml`), y pruebas de rutas HTTP, interfaz, agente y vigencia de rutas documentadas.
- **Puntos de entrada:**
  - Configuración y pipeline: `bunfig.toml`, `package.json`, `.github/workflows/ci.yml`
  - Harness de base temporal: `packages/kernel/src/pruebas.ts`, `packages/kernel/src/env-pruebas.ts`
  - Pruebas transversales web: `apps/web/tests/seguridad.test.ts`, `apps/web/tests/enlaces-seguros.test.ts`, `apps/web/tests/titulos.test.ts`, `apps/web/tests/pizarra.test.ts`
  - Pruebas del agente: `apps/agente/tests/whatsapp.test.ts`, `apps/agente/tests/reglas.test.ts`, `apps/agente/tests/funcionario.test.ts`, `apps/agente/tests/verificaciones.test.ts`
  - Integridad de rutas en documentación: `scripts/docs/indice.test.ts`
- **Invariantes que viven aquí:**
  - Las pruebas de kernel corren contra PostgreSQL real (nunca mock de SQL) aislando cada archivo en un esquema temporal que se elimina al finalizar.
  - Los archivos `*.trampas.test.ts` reproducen casos límite de cupo, concurrencia, facturas duplicadas, recibidos, listas restrictivas y precios de referencia.
  - `scripts/docs/indice.test.ts` falla si alguna ruta del repositorio entre comillas invertidas en `docs/INDICE-AGENTES.md` o `README.md` deja de existir.

### 8. `docs`

- **Propósito:** especificaciones de fuentes públicas, política de precios de referencia, arquitectura del agente, exportación OCDS, casos esperados, investigación sobre el corte y guía del jurado.
- **Puntos de entrada:**
  - `docs/INDICE-AGENTES.md` (este índice)
  - [Atlas de arquitectura](arquitectura/atlas.html) (`docs/arquitectura/atlas.html`), documento técnico de la implementación.
  - `docs/precios-de-referencia.md` y `docs/precios-en-emergencia.md`
  - `docs/fuentes-de-datos.md` y `docs/datos-abiertos-ocds.md`
  - `docs/agente.md` y `docs/diseno/tablero-vivo.md`
  - `docs/casos/resultados-esperados.md` y `docs/investigacion/patrones-gasto-sismo.md`
  - `docs/contexto/ocp-y-ocds.md` y `docs/contexto/quien-decide-ley-1523.md`
  - `docs/entrega/enlaces.md`, `docs/entrega/criterios.md` y `docs/entrega/publicacion.md`
- **Invariantes que viven aquí:**
  - La documentación distingue explícitamente fuentes reales de verificaciones simuladas y declara los límites de cada conjunto de datos y del catálogo de precios.
- **Pruebas que las hacen cumplir:**
  - `scripts/docs/indice.test.ts` (verifica existencia de rutas referenciadas en `README.md` y `docs/INDICE-AGENTES.md`)

## Dónde mirar primero

| Pregunta de revisión | Empezar por | Luego verificar con |
| --- | --- | --- |
| **Seguridad y privacidad** | `apps/web/lib/sesion.ts`, `apps/web/lib/auth.ts`, `apps/web/next.config.ts`, `packages/ontology/src/privacidad.ts` | `apps/web/tests/seguridad.test.ts`, `packages/ontology/src/privacidad.test.ts`, `packages/kernel/src/lecturas/vista.test.ts`, `apps/web/lib/atlas/privacidad.test.ts`, `apps/web/lib/acceso.test.ts` |
| **Lógica de dinero, cupo y sobrecosto** | `packages/ontology/src/cupo.ts`, `packages/ontology/src/cascada.ts`, `packages/ontology/src/precios.ts`, `packages/kernel/src/ejecutor.ts`, `packages/kernel/src/handlers/presupuesto/asignaciones.ts`, `packages/kernel/src/handlers/compras/entregas.ts`, `packages/kernel/src/handlers/compras/facturas.ts` | `packages/kernel/src/handlers/presupuesto/presupuesto.test.ts`, `packages/kernel/src/handlers/presupuesto/concurrencia.trampas.test.ts`, `packages/kernel/src/handlers/compras/recibido.trampas.test.ts`, `packages/kernel/src/handlers/compras/facturas.trampas.test.ts`, `packages/kernel/src/handlers/presupuesto/asignaciones.precios.test.ts` |
| **Seguridad del agente y WhatsApp** | `apps/web/lib/agente/guarda-salida.ts`, `apps/web/lib/agente/evidencia-numerica.ts`, `apps/agente/agent/channels/whatsapp.ts`, `apps/agente/agent/lib/simulacion.ts`, `apps/agente/agent/lib/memoria-privacidad.ts`, `apps/agente/agent/memory/file.ts` | `apps/web/lib/agente/guarda-salida.test.ts`, `apps/web/lib/agente/guarda-tablero.test.ts`, `apps/agente/tests/whatsapp.test.ts`, `apps/agente/tests/reglas.test.ts`, `apps/agente/tests/funcionario.test.ts` |
| **Procedencia de datos y corte público** | `docs/fuentes-de-datos.md`, `scripts/datos/sismo.ts`, `scripts/datos/transformar.ts`, `scripts/datos/publicar.ts`, `apps/web/public/datos/sismo/meta.json`, `apps/web/app/api/publico/ocds/route.ts` | `scripts/datos/transformar.test.ts`, `scripts/datos/publicar.test.ts`, `scripts/datos/reproducir.test.ts`, `packages/kernel/src/lecturas/ocds.test.ts`, `apps/web/app/api/publico/ocds/route.test.ts` |
| **Interfaz y rutas web** | `apps/web/app/page.tsx`, `apps/web/app/vista/page.tsx`, `apps/web/app/atlas/page.tsx`, `apps/web/app/entrega/page.tsx`, `apps/web/app/mesa/layout.tsx`, `apps/web/app/mesa/page.tsx`, `apps/web/components/landing/relato.tsx` | `apps/web/app/vista/page.test.tsx`, `apps/web/app/entrega/page.test.tsx`, `apps/web/components/tablero.test.tsx`, `apps/web/components/mesa/operacion.test.tsx`, `apps/web/tests/enlaces-seguros.test.ts`, `apps/web/tests/titulos.test.ts` |

## Puntos ciegos conocidos

Lo que las pruebas automatizadas actuales **no** cubren, derivado directamente del código y de `.github/workflows/ci.yml`:

1. **ClickHouse Cloud en vivo se omite sin credenciales.** En `packages/kernel/src/precios/clickhouse.test.ts`, la suite real usa `describe.skipIf(!hayClickHouse)`. En CI (donde no se inyectan `CLICKHOUSE_URL`, `CLICKHOUSE_USER` ni `CLICKHOUSE_PASSWORD`), solo corren pruebas con `fetch` simulado y pruebas de lectura sobre `precios_referencia` en PostgreSQL.
2. **Integraciones externas reales no se llaman en `bun test`.** La API de Croma (`packages/kernel/src/verificaciones/puerto.ts`), el envío real a Kapso (`apps/agente/agent/lib/whatsapp.ts`), los endpoints Socrata de `datos.gov.co` (`scripts/datos/socrata.ts`) y la inferencia real del modelo de lenguaje en `eve` (`apps/agente/agent/agent.ts`) se cubren mediante dobles de prueba o modo simulado, no contra los proveedores reales.
3. **Sin pruebas E2E de navegador en CI.** `.github/workflows/ci.yml` ejecuta `bun run check`, `bun test`, `bun run build` y las pruebas y compilación de `apps/agente`, pero no levanta un navegador real ni ejecuta `scripts/landing/verificar.mjs` (verificación manual). Problemas de hidratación, diseño responsivo o interacción DOM real pueden pasar sin detectarse.
4. **Páginas de la Mesa y autenticación completa con cookies.** Existen pruebas de componentes (`apps/web/components/mesa/operacion.test.tsx`, `apps/web/components/mesa/alertas.test.tsx`) y de lógica de acceso (`apps/web/lib/acceso.test.ts`, `apps/web/lib/sesion.test.ts`), pero no hay pruebas de integración de página completa para `apps/web/app/mesa/page.tsx`, `apps/web/app/mesa/acciones/page.tsx`, `apps/web/app/mesa/alertas/page.tsx`, `apps/web/app/mesa/atlas/page.tsx`, `apps/web/app/mesa/espina/page.tsx`, `apps/web/app/atlas/page.tsx` ni `apps/web/app/entrar/page.tsx` atravesando `apps/web/app/api/auth/[...all]/route.ts`.
5. **Artículos fuera del catálogo de precios de referencia.** `packages/kernel/src/precios/descripciones.ts` y `packages/kernel/src/precios/catalogo.ts` cubren solo artículos estandarizados con tabla curada (por ejemplo, el rubro de agua no tiene descripciones mapeadas). Las asignaciones con concepto en texto libre fuera del catálogo no disparan alerta de sobrecosto ni `PRECIO_SIN_COMPARAR` (detallado en `docs/precios-de-referencia.md`).
6. **Vigencia del corte publicado en `apps/web/public/datos/sismo/`.** Las pruebas verifican formato, privacidad y coherencia interna de los JSON publicados y sus fixtures, pero no re-extraen contra SECOP II en cada pull request; la frescura del corte depende de correr los scripts de `scripts/datos/`.
7. **Compilación de `apps/agente` y prueba de `gitleaks` separadas del flujo local mínimo.** `apps/agente` requiere Node 24 para `eve build` (`cd apps/agente && bun run build`), paso que no corre en `bun run build` de la raíz. Además, en `scripts/guardia.test.ts` la prueba de pre-commit con cambios grandes se omite si `gitleaks` no está instalado localmente (en `.github/workflows/ci.yml` el escaneo corre en un paso propio).
