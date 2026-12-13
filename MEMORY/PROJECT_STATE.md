# Estado actual del proyecto

Última actualización: 2026-12-12 19:20 COT, por Claude en la sesión de Carlos Parra.

Antes de trabajar, cada sesión lee este archivo y luego `DECISIONS.md`, `ERRORS_AND_LESSONS.md` y `PENDING.md`. `IDEAS.md` y `SESSION_LOG.md` se consultan cuando hacen falta. `AGENTS.md` sigue siendo la autoridad sobre las reglas técnicas del repositorio. Esta carpeta no las reemplaza.

> Advertencia de frescura. Lo que se dice aquí del repositorio se basa en el clone local de Carlos Parra. Su último `git fetch` fue a las 15:10 COT del 2026-12-12. Lo que pasó en GitHub después de esa hora no está reflejado. Confírmalo con `git fetch` antes de actuar.

## Objetivo general

Control Vivo controla el gasto de una emergencia antes de comprometer y antes de pagar, no cuando el dinero ya se giró. Las reglas deciden, la IA explica y las personas firman lo que requiere firma.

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
6. **Validaciones simuladas:** las de DIAN (CUFE) y RUES son simuladas y se rotulan así en la interfaz.

## Entregables

- Video de máximo 2 minutos.
- Enlace del producto para que el jurado lo pruebe.
- El repositorio, público durante el evento.

## Estado actual (corte 15:10 COT del clone local)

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

| Rama | Autor | Último cambio |
|---|---|---|
| `lane/mesa` | Carlos D. Escobar-Valbuena | Ronda 4 de revisión del PR #2 (Mesa de Control) |
| `lane/precios` | Carlos D. Escobar-Valbuena | Tabla literal curada para sobreprecio, en lugar de un parser de descripciones |
| `lane/agente` | Carlos D. Escobar-Valbuena | Guardia de costo antes del modelo y límites explícitos del agente |
| `docs/pizarra` | Carlos D. Escobar-Valbuena | Pizarra con validador estricto y sin importar archivos |
| `chore/autonomia-segura` | Carlos D. Escobar-Valbuena | Guardia de comandos |
| `lane/qa` | Juan Carlos León | Casos esperados T1 a T20, mini SPEC de T2, T5b/T5c y T9, compuerta de demo T15 |
| `qa/compras-trampas` | Juan Carlos León | Pruebas T5, T5b y T5c de facturas repetidas |
| `qa/presupuesto-trampas` | Juan Carlos León | Pruebas T1, T2, T16 y T19 del cupo |
| `qa/t9-actividad` | Juan Carlos León | T9 en rojo: la actividad del proveedor se valida al asignar |

### Falta (según los objetivos y lo visto)

- Vista Ciudadana pública. No hay evidencia de una rama para ella.
- Despliegue en Vercel con el enlace para el jurado.
- Video de 2 minutos.
- Actualizar `README.md`: su sección "Estado" todavía dice que el repo solo contiene ese documento.
- No se sabe si existe la integración con ClickHouse ni el "advisor" de Claude más allá de `lane/agente`. Falta verificarlo.

## Próximo paso recomendado

1. Hacer `git fetch` y revisar qué cambió después de las 15:10.
2. Que el orquestador revise el PR de esta carpeta (`docs/memoria`) y decida si `AGENTS.md` debe apuntar a `MEMORY/` (ver `PENDING.md`).
3. Reiniciar el agente de sincronización de Carlos Parra (ver `ERRORS_AND_LESSONS.md`, E-03).

## Archivos relevantes

**En el repositorio:**

- `AGENTS.md`: primer de agentes y reglas del kernel. `CLAUDE.md` solo lo importa.
- `packages/ontology`: contrato declarativo, sin I/O. Incluye `src/cupo.ts` (`estadoCupo`) y `src/acciones/`.
- `packages/kernel`: esquema, migraciones (`001_base.sql` es el contrato y no se edita), ejecutor y handlers (`presupuesto`, `compras`).
- `app/api/actions/[actionId]/route.ts`: único endpoint de escritura.

**Fuera del repositorio, solo en el equipo de Carlos Parra** (`Desktop\Hackaton`):

- `control-vivo-sync/`: agente de sincronización (PowerShell y la tarea de Windows "ControlVivoSync"). `actualizaciones.md` registra lo que hace el equipo.
- `reporte-reconstruccion-sismo.html` y su `.zip`: reporte "¿A dónde va la plata de la reconstrucción?" (SECOP vía Croma).
- `contratos_sismo_secop_2026-12-12.csv`: 1.252 contratos del SECOP que mencionan el sismo.
- `hallazgos_llamativos_sismo_2026-12-12.md` y `analisis_legal_casos_sismo_2026-12-12.md`: patrones de riesgo en contratos reales.
- `precios_unitarios_*.csv`, `diferencias_precios_*.csv` y `posibles_duplicados_*.csv`.

## Problemas actuales

- **Agente de sincronización detenido.** Parece que no corre desde las 15:10: es el último `FETCH_HEAD` y la última línea de `sync-agent.log`. Tampoco hay registro de que la v2 haya arrancado (E-03).
- **Este clone no sube nada por sí solo.** Está en `main` y el agente nunca sube `main`. Para subir hay que estar en una rama propia.
- **La sesión de Claude no llega a GitHub.** Su sandbox recibe 403 del proxy. No puede hacer push ni fetch (E-01).

## Restricciones importantes

Ver `AGENTS.md`.

- Cada quien trabaja en su rama y abre un PR a `main`. No se hace force push ni se usa `--no-verify`. Solo el orquestador (Carlos D. Escobar-Valbuena) fusiona en `main` y toca la fundación.
- Cada uno se queda en el alcance de archivos de su tarea. No se edita `001_base.sql`.
- El dinero es COP entero en `bigint`, nunca float. Toda escritura pasa por el ejecutor. PostgreSQL decide.
- Los datos semilla son ficticios. No se usan nombres de empresas reales.
- Ningún número aparece en la interfaz o en el README si no lo calculó el sistema.
- Antes de dar algo por terminado se corren `bun run check` y `bun test` y se pega la salida.
- Fuera de alcance: APIs externas en el camino crítico, SSO, GPS/QR/offline, plantillas de WhatsApp, servidor MCP propio y generación de imágenes.
- Hay un hook de commit que escanea secretos. En las pruebas se usa `llaveDePrueba()`.

## Decisiones que afectan el estado actual

Ver `DECISIONS.md`. Las más importantes son D-01 (ramas y PR), D-04 (DIAN y RUES simulados), D-06 (no publicar en el repo hallazgos sobre empresas reales) y D-07 (esta carpeta de memoria).
