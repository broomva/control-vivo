# Un recorrido por el gasto

## Lectura inicial

Revisión local del corte del 12 de diciembre de 2026, a 1440 y 390 px.
Las rutas privadas requerían una conexión autenticada a PostgreSQL.
Para ver la Mesa se montó la página con la lectura vacía de
`components/mesa/operacion.test.tsx` y el corte real. La comparación del
Atlas interno se basa en el código. No se verificaron saldos en vivo.

| Superficie | Pregunta que responde | Qué se repite o se pierde |
| --- | --- | --- |
| /vista | ¿Qué contrato puedo consultar y descargar? | Repite los importes del Atlas como tres cifras del mismo peso. En móvil la búsqueda queda al final de la primera pantalla. Falta una lectura territorial y de los pagos. |
| /atlas | ¿Por dónde pasó el dinero y qué documentos lo respaldan? | Flujo, territorio y proveedores parten del mismo corte. Hay que cambiar de pestaña para vincular la sede con las señales. |
| /mesa | ¿Qué requiere una decisión del equipo? | Ya incluye el mapa, el flujo y el grafo. Repite el total firmado encima del flujo y alterna operaciones del espacio y contratos publicados sin una secuencia estable. |
| /mesa/atlas | ¿Cómo se explica una operación del fondo? | Repite el fondo y el grafo. El detalle de la cadena de eventos, las acciones y la cobertura operativa sigue siendo propio del espacio. |

## Estructura compartida

1. **Dinero.** Un importe firmado en COP, barras proporcionales de facturación y pago y columnas por semana de firma. La selección por palabras puede incluir contratos ajenos a la emergencia. El desplegable del flujo reutiliza el diagrama del Atlas.
2. **Territorio.** Mapa de sedes de las entidades y comparación con el IPM. El lugar de firma no demuestra el lugar de entrega.
3. **Actores.** Del contrato a la entidad, el proveedor, la factura y el pago. El grafo lleva pesos en las relaciones y deja explorar otros expedientes. El navegador ciudadano solo recibe la proyección pública.
4. **Revisión.** Señales por proveedor y alcance de cada regla. El cupo depende del total comprometido vigente. Solo la Mesa conoce el saldo, las alertas abiertas y los topes de su espacio.
5. **Motor.** Decisiones simuladas, motivos de exclusión y serie semanal. Se explicita qué contratos quedaron sin evaluar. Un bloqueo simulado no equivale a una actuación de SECOP.

El índice enlaza cada pregunta. La búsqueda de contratos, las facturas y la
descarga OCDS siguen en la vista ciudadana. Una consulta con `q` da prioridad
a la lista. La Mesa conserva las acciones por rol, el fondo, la ejecución y la
actividad del agente. Las dos rutas del Atlas conservan los enlaces de detalle.

El riel y las marcas de registro siguen la portada. El vidrio se reserva para
el indicador principal y los controles sobre lienzos. Las cifras se leen sobre
fondos sólidos al reducir la transparencia. Las tablas permiten consultar los
valores sin depender del color o del movimiento.
