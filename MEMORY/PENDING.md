# Pendientes

La sesión del 12 de diciembre de 2026 a las 19:20 COT registró lo que se veía en la copia local del sábado a las **15:10 COT**. Se conserva la lista original con la resolución posterior de P-05. Las prioridades y los estados que figuran abajo corresponden a esa sesión.

## Desde entonces · 2026-12-12 21:14 COT

- [#17](https://github.com/broomva/control-vivo/pull/17) P-08. Se controla el sobrecosto al asignar. ClickHouse calcula las [bandas de precios](../docs/precios-de-referencia.md) y PostgreSQL decide.
- [#31](https://github.com/broomva/control-vivo/pull/31) P-01, P-04 y P-07. El README actualizado enlaza la [Vista Ciudadana desplegada](https://control-vivo.vercel.app/) y la guía del jurado.
- [#44](https://github.com/broomva/control-vivo/pull/44) P-03 y P-08. Turborepo incluye la aplicación web y el agente en el mismo repositorio.
- [#45](https://github.com/broomva/control-vivo/pull/45) P-02. El kit incluye montaje y narración. Esta integración por sí sola no acredita la publicación del video ni la de redes sociales.
- [#47](https://github.com/broomva/control-vivo/pull/47) P-04. La Vista Ciudadana permite filtrar por aportante, rubro, estado y compra.
- [#50](https://github.com/broomva/control-vivo/pull/50) P-04. La ruta pública `GET /api/publico/ocds` publica las compras en OCDS 1.1. El enlace en la Vista Ciudadana está pendiente en el [PR #53](https://github.com/broomva/control-vivo/pull/53).

## Registro histórico · 2026-12-12 15:10 COT

### CRÍTICO

#### P-01 · Enlace del producto desplegado para el jurado

- **Por qué falta:** no hay evidencia de despliegue en el clone local.
- **Dependencias:** que se fusionen `lane/mesa` y la Vista Ciudadana, y las variables en Vercel.
- **Estado:** sin verificar.
- **Próximo paso:** preguntarle al orquestador.

#### P-02 · Video y publicación en redes

La [página oficial del reto](https://hack.usecroma.com/retos/gasto-de-la-emergencia/md) pide un video con presentación y demostración, idealmente de 1 a 1,5 minutos, y una publicación en LinkedIn o X. El repositorio y los documentos de apoyo son opcionales.

- **Por qué falta:** no hay evidencia.
- **Dependencias:** un producto que se pueda demostrar (P-01).
- **Estado:** sin iniciar, por lo que se sabe.
- **Próximo paso:** definir el guion en cuanto la demo T15 de QA pase.

### ALTO

#### P-03 · Fusionar las ramas abiertas

Son `lane/mesa` (PR #2), `lane/precios`, `lane/agente`, `docs/pizarra`, `chore/autonomia-segura` y las ramas `qa/*`.

- **Por qué falta:** están en revisión.
- **Dependencias:** solo el orquestador fusiona (D-01).
- **Estado:** en progreso a las 15:10.
- **Próximo paso:** `git fetch` y revisar los PR abiertos.

#### P-04 · Vista Ciudadana (pública)

- **Por qué falta:** no se ve una rama dedicada.
- **Dependencias:** `lane/mesa` y las lecturas del kernel.
- **Estado:** sin verificar.
- **Próximo paso:** confirmarlo con el orquestador.

#### P-05 · Reiniciar el agente de sincronización local

- **Por qué falta:** parece detenido desde las 15:10 (E-03).
- **Dependencias:** acceso al equipo donde corre el agente.
- **Estado:** hecho (2026-12-12 19:44). El agente v2 corre y sube la rama `docs/memoria` (ver E-03).

#### P-06 · Fusionar el PR `docs/memoria` y decidir si `AGENTS.md` apunta a `MEMORY/`

- **Por qué falta:** `AGENTS.md` es fundación y solo la toca el orquestador.
- **Dependencias:** D-01.
- **Estado:** el PR está por abrir o en revisión.
- **Próximo paso:** si se aprueba, el orquestador agrega a `AGENTS.md` una línea como "Antes de trabajar, lee `MEMORY/PROJECT_STATE.md`, `DECISIONS.md`, `ERRORS_AND_LESSONS.md` y `PENDING.md`". Sin esa línea, las sesiones nuevas no sabrán que la carpeta existe.

### MEDIO

#### P-07 · Actualizar la sección "Estado" del `README.md`

- **Por qué falta:** todavía dice que el repo solo contiene el README.
- **Dependencias:** el orquestador. Además, la regla prohíbe números en el README que el sistema no haya calculado.
- **Estado:** abierto.
- **Próximo paso:** el orquestador, antes de la entrega.

#### P-08 · Confirmar si ClickHouse y el advisor de IA están en el alcance de la entrega

- **Por qué falta:** no hay evidencia en `main`.
- **Dependencias:** decisión del equipo.
- **Estado:** sin verificar.
- **Próximo paso:** preguntar.

### BAJO

#### P-09 · Desagregar las "otras 4 líneas" del PAE nacional

Son riesgo sísmico, infraestructura y servicios públicos, reactivación económica y ambiente.

- **Por qué falta:** solo se conoce su suma, unos $4,0 billones calculados como residuo.
- **Dependencias:** conseguir el PDF completo del PAE.
- **Estado:** abierto.
- **Próximo paso:** obtener el documento.

### Completados

- (2026-12-12) Agente de sincronización v2 que no sube a `main` (E-04).
- (2026-12-12) Reporte "¿A dónde va la plata de la reconstrucción?" y CSV del SECOP, guardados fuera del repo.
- (2026-12-12) Compendio de necesidades del PAE y gráficos (en el chat). Las cifras están en `IDEAS.md`, sección contexto.
- (2026-12-12) Creación de `MEMORY/` (D-07).
