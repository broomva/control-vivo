# Corte 3 · Producción

[Storyboard](STORYBOARD.md) · [Texto de Lumina con entradas](locucion.txt) · Duración de 90 segundos. El [guion ejecutable](GUION.md) indica cómo reproducir el montaje con esquemas o capturas. El orden recorre las decisiones de un fondo. El retiro y el rescate abren la historia de los kits. El pago sin recibido la cierra. Marcar cada cambio de compra para distinguir los ejemplos de la Mesa.

## Qué se puede mostrar

Base comprobada en [main · b9c38d5f](https://github.com/broomva/control-vivo/tree/b9c38d5f44bc2e97d8f23bc8b4fc52f5e33f5220). Los casos de demostración provienen del [escenario](https://github.com/broomva/control-vivo/blob/b9c38d5f44bc2e97d8f23bc8b4fc52f5e33f5220/scripts/demo/escenario.ts). Capturas el domingo de 08:00 a 10:00, hora de Bogotá. Usar resultados existentes o Simular. Para Confirmar, mostrar el intento ya registrado en la espina.

| Riesgo | Qué comprueba el producto | Toma disponible y alternativa |
|---|---|---|
| Gasto fuera de prioridad | La coordinación elige qué atender. El [territorio](https://github.com/broomva/control-vivo/blob/b9c38d5f44bc2e97d8f23bc8b4fc52f5e33f5220/packages/kernel/src/lecturas/necesidades.ts) cruza necesidades y compras. El [cupo](https://github.com/broomva/control-vivo/blob/b9c38d5f44bc2e97d8f23bc8b4fc52f5e33f5220/packages/ontology/src/cupo.ts) impide exceder el tope. La prioridad por sí sola no bloquea. | En `/mesa/atlas?vista=cobertura`, mostrar cobertura solo si existe una necesidad correspondiente. Si falta, abrir en Educación en /mesa. Seguir retiro, RUBRO_CONGELADO, traslado desde Reserva y transporte permitido. Se trasladan porcentajes. No atribuir al sistema la elección de los kits. |
| Sobrecosto | [Precio por unidad](https://github.com/broomva/control-vivo/blob/b9c38d5f44bc2e97d8f23bc8b4fc52f5e33f5220/packages/kernel/src/handlers/presupuesto/asignaciones.ts) frente a compras comparables. El bloqueo exige una referencia suficiente y superar el umbral de bloqueo. | /mesa/acciones → Simular una asignación de Salud con cupo, descripción exacta del catálogo de botiquines y unidad compatible. La toma predeterminada muestra la revisión por PRECIO_SIN_COMPARAR. Reservar el bloqueo para una captura que muestre SOBRECOSTO. Es una simulación aparte del escenario cargado. |
| Proveedor sin trayectoria reportada | [Inscripción y precalificación](../packages/ontology/src/verificaciones.ts). La falta de contratos reportados genera revisión humana. Se permite apartar cupo con alerta. Mientras siga en revisión, el proveedor no puede contratar ni recibir pagos. | En `/mesa/atlas?vista=espina`, mostrar la reserva de módulos con PROVEEDOR_EN_REVISION. El escenario resuelve la revisión antes de aprobar. Para mostrar PROVEEDOR_SIN_PRECALIFICAR, simular la aprobación de una reserva que siga en revisión. Si no hay ninguna, mantener la reserva con alerta y explicar la regla en el rótulo «Sin precalificación no se contrata». |
| Factura duplicada | [Registro](https://github.com/broomva/control-vivo/blob/b9c38d5f44bc2e97d8f23bc8b4fc52f5e33f5220/packages/kernel/src/handlers/compras/facturas.ts) por emisor, número normalizado y tipo, o por CUFE. Aquí se usa la primera coincidencia. | `/mesa/acciones` → Simular y enfocar FACTURA_DUPLICADA. La simulación se revierte. Seguir el intento confirmado en `/mesa/espina`, donde aparecen la decisión, el hash y «Cadena íntegra». |
| Pago sin soporte | [Giro](https://github.com/broomva/control-vivo/blob/b9c38d5f44bc2e97d8f23bc8b4fc52f5e33f5220/packages/kernel/src/handlers/compras/entregas.ts) con factura registrada y sin recibido de los kits. | Mostrar SIN_RECIBIDO en el resultado de Simular o en el evento del pago de kits en `/mesa/atlas?vista=espina`. Mantener la factura y el bloqueo. El plano funciona sin el desglose de facturas validadas de [#32](https://github.com/broomva/control-vivo/pull/32). |
| Seguimiento ciudadano | Las constancias requieren una sesión autorizada y un aporte vigente con respaldo real. | 01:14–01:18. Omitir la constancia si falta respaldo. La Vista ciudadana muestra contratos de SECOP II. |
| Datos públicos | El Atlas presenta contratos de SECOP independientes del escenario. El mapa ubica sedes de entidades contratantes. Una señal orienta la revisión humana. | 01:18–01:24. En `/atlas?vista=proveedores`, encuadrar mapa, señal, fuente y fecha del registro cuando exista. Distinguirla de la fecha de corte. Mostrar el nombre publicado en `/atlas?vista=flujo`. Mantener la indicación de pagos sin reporte cuando corresponda. |

Mantener identificados el escenario de demostración y las consultas simuladas de RUES y DIAN. Con una clave configurada y fuera del modo simulado, las consultas para personas jurídicas pasan por un intermediario. Conservar los nombres de SECOP II y excluir correos e identificadores privados. Las cifras vienen únicamente de la pantalla del producto. El contador de capítulos indica avance editorial.

## Consumo previsto de voz

Lumina · español de Colombia · Eleven v4. La hoja contiene **167 palabras y 1.048 caracteres**. La pronunciación de SECOP, J&C y PNUD deja **1.055 caracteres**. Las primeras dos frases suman 173 por voz. Comparar tres voces y reutilizar la muestra elegida para el resto del corte consume 1.401 caracteres con la caché de v4 vacía. Las tomas de otros modelos se conservan aparte.

Entre 00:32 y 00:37 mantener por defecto «Falta una referencia comparable. El precio pasa a revisión.» y el rótulo «Precio por revisar». Solo si la captura muestra SOBRECOSTO, sustituir voz y subtítulo por «Esta oferta supera el límite. La compra se bloquea.» y el rótulo por «Compra bloqueada». La variante de bloqueo resta ocho caracteres. Elegir las tomas antes de pedir la voz. Acortar cualquier frase que exceda el tiempo disponible y conservar la velocidad natural.

## Música de fondo

[Clean Soul, de Kevin MacLeod · Incompetech](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300033). Piano eléctrico y bajo. Uso gratuito con atribución bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Mantener la música 20 dB por debajo de la voz durante la narración. Entrar con el pulso, sin golpes entre capítulos. Fundir al cierre. La mezcla queda para el montaje final.

### Crédito para la descripción de la entrega si se usa la pista

> Música «[Clean Soul](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300033)», Kevin MacLeod (Incompetech), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fragmento recortado, con fundidos y ajuste de nivel.
