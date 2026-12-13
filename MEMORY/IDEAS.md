# Ideas (no aprobadas)

Las propuestas se conservan junto con las funciones que ya cubren parte de ellas. Las decisiones se registran en `DECISIONS.md`.

## Reglas a partir de registros públicos (D-06)

Los ejemplos proceden de la [investigación externa de SECOP I y II y del RUES](../docs/investigacion/patrones-gasto-sismo.md). La consulta original no figura en el repositorio y se desconoce la fecha de corte.

- **I-01 · Cotizaciones proporcionales.** Alertar cuando las cotizaciones perdedoras son múltiplos casi exactos de la ganadora. Se propone revisar los soportes de las cotizaciones.
- **I-02 · Contrato desproporcionado frente a ingresos.** Alertar si el valor asignado a un proveedor supera N veces sus ingresos anuales declarados.
- **I-03 · Proveedor recién creado.** Ya existe la alerta de revisión [`EMPRESA_RECIENTE`](../packages/kernel/src/handlers/compras/proveedores.ts) cuando RUES vía Croma aporta una fecha de constitución reciente.
- **I-04 · Un mismo CDP respalda varios contratos.** Alertar cuando el mismo certificado de disponibilidad sostiene más de un compromiso.
- **I-05 · Huecos en la numeración y contratos en $0.** Alertar cuando faltan números en la secuencia de contratos de una entidad, o cuando se publican contratos con valor cero.
- **I-06 · Beneficiario con doble entrega.** Alertar cuando la misma persona recibe dos veces la misma ayuda.

## Producto

- **I-07 · Cruce entre necesidades del PAE y gasto.** Comparar las necesidades del PAE por departamento y línea con lo contratado en el SECOP, para la Vista Ciudadana o como contexto de la demo. Ojo: los números de la interfaz tienen que salir del sistema.
- **I-08 · Fuente real opcional fuera del camino crítico.** El [PR #25](https://github.com/broomva/control-vivo/pull/25) incorporó consultas de RUES y DIAN mediante Croma (D-04). Se conserva la propuesta de lectura opcional de SECOP.

## Contexto de datos (referencia, no requisito)

**PAE nacional del sismo del 10 de agosto de 2026.** Las notas originales atribuyen estas cifras a la versión de octubre de 2026 de la UNGRD. El repositorio no contiene el documento aprobado ni una consulta para verificar las cifras. Se conservan como referencias por comprobar.

- **Valor de los programas:** $58,29 billones para 2026–2030. Son $14,99 billones en 2026–2027 y $43,30 billones en 2028–2030.
- **Por línea.** Las filas están redondeadas a una cifra decimal, por lo que su suma puede diferir del total publicado en las notas.

| Línea | Valor (billones) |
|---|---|
| Servicios sociales | $24,8 |
| Vivienda y hábitat | $20,1 |
| Transversales | $4,9 |
| Rehabilitación | $4,5 |
| Otras 4 líneas (residuo) | $4,0 |

Las notas atribuyen el desglose por línea a Corficolombiana, vía El Nuevo Siglo, en una publicación del 30 de noviembre de 2026.

- **Financiación por verificar.** Los componentes anotados en billones de pesos son Estado $3,84, multilaterales $3,11, sector privado $1,24 y cooperación $0,03. Su suma difiere del total original. Quedan pendientes el total y la brecha hasta cotejarlos con la fuente.

**Versiones por contrastar.** Las notas atribuyen al borrador del PAE (sur.org.co, 12 de octubre) $54,32 billones programados, $49,38 billones de necesidades sectoriales y $16,01 billones para vivienda. Atribuyen a la versión aprobada $58,29 billones en programas y $50,84 billones en necesidades. Antes de citar esas cifras hay que comprobar la versión y la fecha de corte.
