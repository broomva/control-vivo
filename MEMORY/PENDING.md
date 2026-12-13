# Pendientes

Corte: 2026-12-12 19:20 COT. Lo del repo se basa en el fetch de las 15:10, así que verifícalo con `git fetch`.

Prioridades: CRÍTICO, ALTO, MEDIO y BAJO. Cuando algo se complete, se mueve a "Completados" y no se vuelve a presentar como pendiente activo.

## CRÍTICO

### P-01 · Enlace del producto desplegado para el jurado

- **Por qué falta:** no hay evidencia de despliegue en el clone local.
- **Dependencias:** que se fusionen `lane/mesa` y la Vista Ciudadana, y las variables en Vercel.
- **Estado:** sin verificar.
- **Próximo paso:** preguntarle al orquestador.

### P-02 · Video de máximo 2 minutos

- **Por qué falta:** no hay evidencia.
- **Dependencias:** un producto que se pueda demostrar (P-01).
- **Estado:** sin iniciar, por lo que se sabe.
- **Próximo paso:** definir el guion en cuanto la demo T15 de QA pase.

## ALTO

### P-03 · Fusionar las ramas abiertas

Son `lane/mesa` (PR #2), `lane/precios`, `lane/agente`, `docs/pizarra`, `chore/autonomia-segura` y las ramas `qa/*`.

- **Por qué falta:** están en revisión.
- **Dependencias:** solo el orquestador fusiona (D-01).
- **Estado:** en progreso a las 15:10.
- **Próximo paso:** `git fetch` y revisar los PR abiertos.

### P-04 · Vista Ciudadana (pública)

- **Por qué falta:** no se ve una rama dedicada.
- **Dependencias:** `lane/mesa` y las lecturas del kernel.
- **Estado:** sin verificar.
- **Próximo paso:** confirmarlo con el orquestador.

### P-05 · Reiniciar el agente de sincronización de Carlos Parra

- **Por qué falta:** parece detenido desde las 15:10 (E-03).
- **Dependencias:** que Carlos Parra lo haga en su equipo.
- **Estado:** abierto.
- **Próximo paso:** ejecutar `reiniciar-agente.ps1` y revisar `sync-agent.log`.

### P-06 · Fusionar el PR `docs/memoria` y decidir si `AGENTS.md` apunta a `MEMORY/`

- **Por qué falta:** `AGENTS.md` es fundación y solo la toca el orquestador.
- **Dependencias:** D-01.
- **Estado:** el PR está por abrir o en revisión.
- **Próximo paso:** si se aprueba, el orquestador agrega a `AGENTS.md` una línea como "Antes de trabajar, lee `MEMORY/PROJECT_STATE.md`, `DECISIONS.md`, `ERRORS_AND_LESSONS.md` y `PENDING.md`". Sin esa línea, las sesiones nuevas no sabrán que la carpeta existe.

## MEDIO

### P-07 · Actualizar la sección "Estado" del `README.md`

- **Por qué falta:** todavía dice que el repo solo contiene el README.
- **Dependencias:** el orquestador. Además, la regla prohíbe números en el README que el sistema no haya calculado.
- **Estado:** abierto.
- **Próximo paso:** el orquestador, antes de la entrega.

### P-08 · Confirmar si ClickHouse y el advisor de IA están en el alcance de la entrega

- **Por qué falta:** no hay evidencia en `main`.
- **Dependencias:** decisión del equipo.
- **Estado:** sin verificar.
- **Próximo paso:** preguntar.

## BAJO

### P-09 · Desagregar las "otras 4 líneas" del PAE nacional

Son riesgo sísmico, infraestructura y servicios públicos, reactivación económica y ambiente.

- **Por qué falta:** solo se conoce su suma, unos $4,0 billones calculados como residuo.
- **Dependencias:** conseguir el PDF completo del PAE.
- **Estado:** abierto.
- **Próximo paso:** obtener el documento.

## Completados

- (2026-12-12) Agente de sincronización v2 que no sube a `main` (E-04).
- (2026-12-12) Reporte "¿A dónde va la plata de la reconstrucción?" y CSV del SECOP, guardados fuera del repo.
- (2026-12-12) Compendio de necesidades del PAE y gráficos (en el chat). Las cifras están en `IDEAS.md`, sección contexto.
- (2026-12-12) Creación de `MEMORY/` (D-07).
