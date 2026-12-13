# Estado del proyecto

La sesión del 12 de diciembre de 2026 a las 19:20 COT describió la copia local del sábado a las **15:10 COT**. Las ramas, faltantes y problemas de esa hora se conservan como registro histórico. Para las reglas técnicas, consultar `AGENTS.md`. Las decisiones, lecciones y tareas se detallan en `DECISIONS.md`, `ERRORS_AND_LESSONS.md` y `PENDING.md`.

## Desde entonces · 2026-12-12 21:14 COT

- [#17](https://github.com/broomva/control-vivo/pull/17) Se controla el sobrecosto al asignar. ClickHouse calcula las [bandas de precios](../docs/precios-de-referencia.md) y PostgreSQL decide.
- [#20](https://github.com/broomva/control-vivo/pull/20) El Atlas permite seguir recursos de SECOP II desde la financiación hasta los pagos.
- [#25](https://github.com/broomva/control-vivo/pull/25) Se integró la verificación de RUES y DIAN mediante Croma, con simulación identificada (D-04).
- [#31](https://github.com/broomva/control-vivo/pull/31) El README y la guía del jurado enlazan la [Vista Ciudadana](https://control-vivo.vercel.app/), el Atlas y la Mesa de Control.
- [#44](https://github.com/broomva/control-vivo/pull/44) El proyecto pasó a Turborepo. La aplicación web está en `apps/web/` y el agente en `apps/agente/`.
- [#45](https://github.com/broomva/control-vivo/pull/45) El kit de video incluye el montaje del corte 3 y la narración en español colombiano.
- [#47](https://github.com/broomva/control-vivo/pull/47) La Vista Ciudadana permite filtrar por aportante, rubro, estado y compra.
- [#50](https://github.com/broomva/control-vivo/pull/50) La ruta pública `GET /api/publico/ocds` publica las compras en OCDS 1.1. El enlace en la Vista Ciudadana está pendiente en el [PR #53](https://github.com/broomva/control-vivo/pull/53).

## Objetivo general

Control Vivo verifica el gasto de emergencia antes de comprometer recursos y antes de pagar. Las reglas deciden, la IA explica y las personas firman lo que requiere firma.

- **Contexto:** GovTech Hackathon 2026, Reto de Reconstrucción (PNUD, con ClickHouse).
- **Lugar y fechas:** Universidad del Rosario, Bogotá, 12 y 13 de diciembre de 2026. El código se escribe desde el sábado 12 a la 1:00 p. m. y la entrega cierra el domingo 13.
- **Equipo:** J&C.
- **Página del reto (autoridad):** https://hack.usecroma.com/retos/gasto-de-la-emergencia

## Objetivos específicos

Están en `AGENTS.md` y `README.md`. Lo que más pesa según el reto es el cupo dinámico y las alertas de facturas. Los formularios son lo que menos pesa.

1. **Cupo por rubro:** es un porcentaje de un total que cambia con cada compromiso. Se recalcula cuando entra o sale presupuesto y bloquea el rubro que llegó a su tope.
2. **Seis piezas:** actores registrados, rubros con tope, proveedores validados, asignación con cupo, factura con constancia de recibido y cuadre permanente (facturado ≤ asignado ≤ tope).
3. **Alertas antes de mover el dinero:** factura repetida, sobreprecio y proveedor atípico.
4. **Auditoría:** todo cambio de topes o asignaciones queda registrado (`spine_events` encadenado por hash).
5. **Agilidad:** el control no debe frenar compras urgentes. Reasignar porcentajes es una acción rápida.
6. **Verificaciones.** La interfaz distingue la simulación de las consultas de RUES y DIAN mediante Croma (D-04).

## Entregables

Según la [página oficial del reto](https://hack.usecroma.com/retos/gasto-de-la-emergencia/md), se pide lo siguiente.

- Un video de presentación y demostración, idealmente de 1 a 1,5 minutos. La demo debe mostrar cómo se verifica el gasto antes de asignar recursos.
- Una publicación en LinkedIn o X.

El repositorio en GitHub y los documentos de apoyo son opcionales.

## Estado histórico · 2026-12-12 15:10 COT

### Terminado y fusionado en `main`

| Commit | Hora | Contenido |
|---|---|---|
| `17c81f4` | 13:10 | Fundación: ontología, kernel, ejecutor de acciones y endpoint único |
| `879fba6` | 13:19 | Declaración del framework para Vercel |
| `f6a92fe` (#8) | 14:10 | CI para cada PR y documentación de la base local |
| `a481c0d` (#1) | 14:37 | Presupuesto: cupo dinámico y rescates por rubro |
| `3301779` (#12) | 14:47 | El DDL nunca sale de `DATABASE_URL`; CI escanea solo la rama |
| `0665adc` (#3) | 15:07 | Compras: validar proveedores y facturas y girar según lo recibido. Incluye las migraciones 020–022 (CUFE, identidad de factura, lista restrictiva) |

### En progreso: ramas abiertas a las 15:10

| Rama | Último cambio |
|---|---|
| `lane/mesa` | Ronda 4 de revisión del PR #2 (Mesa de Control) |
| `lane/precios` | Tabla literal curada para sobreprecio, en lugar de un parser de descripciones |
| `lane/agente` | Guardia de costo antes del modelo y límites explícitos del agente |
| `docs/pizarra` | Pizarra con validador estricto y sin importar archivos |
| `chore/autonomia-segura` | Guardia de comandos |
| `lane/qa` | Casos esperados T1 a T20, mini SPEC de T2, T5b/T5c y T9, compuerta de demo T15 |
| `qa/compras-trampas` | Pruebas T5, T5b y T5c de facturas repetidas |
| `qa/presupuesto-trampas` | Pruebas T1, T2, T16 y T19 del cupo |
| `qa/t9-actividad` | T9 en rojo: la actividad del proveedor se valida al asignar |

### Faltantes anotados a las 15:10

- Vista Ciudadana pública. No hay evidencia de una rama para ella.
- Despliegue en Vercel con el enlace para el jurado.
- Video de presentación y demostración.
- Actualizar `README.md`: su sección "Estado" todavía dice que el repo solo contiene ese documento.
- No se sabe si existe la integración con ClickHouse ni el "advisor" de Claude más allá de `lane/agente`. Falta verificarlo.

### Pasos propuestos en esa sesión

1. Hacer `git fetch` y revisar qué cambió después de las 15:10.
2. Que el orquestador revise el PR de esta carpeta (`docs/memoria`) y decida si `AGENTS.md` debe apuntar a `MEMORY/` (ver `PENDING.md`).
3. Reiniciar el agente de sincronización local (ver `ERRORS_AND_LESSONS.md`, E-03).

### Archivos relevantes en ese momento

**En el repositorio:**

- `AGENTS.md`: primer de agentes y reglas del kernel. `CLAUDE.md` solo lo importa.
- `packages/ontology`: contrato declarativo, sin I/O. Incluye `src/cupo.ts` (`estadoCupo`) y `src/acciones/`.
- `packages/kernel`: esquema, migraciones (`001_base.sql` es el contrato y no se edita), ejecutor y handlers (`presupuesto`, `compras`).
- `app/api/actions/[actionId]/route.ts`: único endpoint de escritura.

**Material local fuera del repositorio**

- `control-vivo-sync/`: agente de sincronización (PowerShell y la tarea de Windows "ControlVivoSync"). `actualizaciones.md` registra lo que hace el equipo.
- `reporte-reconstruccion-sismo.html` y su `.zip`: reporte "¿A dónde va la plata de la reconstrucción?" (SECOP vía Croma).
- `contratos_sismo_secop_2026-12-12.csv`: La [investigación externa](../docs/investigacion/patrones-gasto-sismo.md) reunió 1.252 contratos de SECOP I y II sin fecha de corte registrada. El [Atlas](../apps/web/public/datos/sismo/meta.json) usa otro filtro y solo contratos de SECOP II. Al 12 de diciembre de 2026 sumaba 979 contratos por COP 237.978.857.557.
- `hallazgos_llamativos_sismo_2026-12-12.md` y `analisis_legal_casos_sismo_2026-12-12.md`: patrones de riesgo en contratos reales.
- `precios_unitarios_*.csv`, `diferencias_precios_*.csv` y `posibles_duplicados_*.csv`.

### Problemas reportados en esa sesión

- **Agente de sincronización detenido.** Parece que no corre desde las 15:10: es el último `FETCH_HEAD` y la última línea de `sync-agent.log`. Tampoco hay registro de que la v2 haya arrancado (E-03).
- **Este clone no sube nada por sí solo.** Está en `main` y el agente nunca sube `main`. Para subir hay que estar en una rama propia.
- **La sesión de Claude no llega a GitHub.** Su sandbox recibe 403 del proxy. No puede hacer push ni fetch (E-01).

## Restricciones importantes

Ver `AGENTS.md`.

- Cada quien trabaja en su rama y abre un PR a `main`. No se hace force push ni se usa `--no-verify`. Solo el orquestador fusiona en `main` y toca la fundación.
- Cada uno se queda en el alcance de archivos de su tarea. No se edita `001_base.sql`.
- El dinero es COP entero en `bigint`, nunca float. Toda escritura pasa por el ejecutor. PostgreSQL decide.
- Los datos semilla son ficticios. No se usan nombres de empresas reales.
- Ningún número aparece en la interfaz o en el README si no lo calculó el sistema.
- Antes de dar algo por terminado se corren `bun run check` y `bun test` y se pega la salida.
- Fuera de alcance: APIs externas en el camino crítico, SSO, GPS/QR/offline, plantillas proactivas de WhatsApp, servidor MCP propio y generación de imágenes.
- La [integración continua](../.github/workflows/ci.yml) revisa el historial con `gitleaks` para detectar secretos. En las pruebas se usa `llaveDePrueba()`.

## Decisiones que afectan el estado actual

Ver `DECISIONS.md`. Las más importantes son D-01 (ramas y PR), D-04 (verificación externa y simulación), D-06 (no publicar en el repo hallazgos sobre empresas reales) y D-07 (esta carpeta de memoria).
