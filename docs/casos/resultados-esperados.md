# Resultados esperados · casos T1 a T22

Contrato de QA del carril `lane/qa`. Cada caso dice qué entra, qué debe responder el sistema y en qué estado está hoy. La autoridad es el reto: <https://hack.usecroma.com/retos/gasto-de-la-emergencia>. Primero se cumple lo que pide y después se suma lo que sube puntaje.

Todos los datos son ficticios. Las cifras están en pesos enteros.

## Juego dorado

Un espacio con un total comprometido de **$10.000.000.000**. Así, 1 punto básico (pb) vale exactamente **$1.000.000** y ninguna cifra se redondea.

| Rubro | Urgencia | Tope (pb) | Piso (pb) | Apartada | Contratada sin pagar | Pagada | Usado | Libre |
|---|---|---|---|---|---|---|---|---|
| AGUA | 1 | 1.200 | 1.000 | 100 M | 250 M | 600 M | 950 M | 250 M |
| ALIMENTACION | 1 | 1.500 | 1.000 | 200 M | 380 M | 900 M | 1.480 M | 20 M |
| SALUD | 1 | 1.500 | 1.000 | 0 | 0 | 0 | 0 | 1.500 M |
| ALOJAMIENTO | 2 | 1.000 | 0 | 150 M | 250 M | 300 M | 700 M | 300 M |
| ESCOMBROS | 3 | 3.000 | 0 | 400 M | 400 M | 400 M | 1.200 M | 1.800 M |
| LOGISTICA | 4 | 1.500 | 0 | 0 | 0 | 0 | 0 | 1.500 M |
| RESERVA | — | 300 | 0 | 0 | 0 | 0 | 0 | 300 M |

Los topes suman 10.000 pb (100 %). Los estados son disjuntos: cuando se paga, el monto sale de la columna de contratada y entra en la de pagada. Por eso usado = apartada + contratada sin pagar + pagada.

## Casos

Estado: ✅ cumple · ⚠️ cumple distinto o sin verificar · ❌ falta. Los comentarios de QA de los PR #1 y #3 explican cada brecha; las cifras vigentes son las de este documento (el comentario del PR #1 usó un juego anterior).

### Cupo dinámico (lo que más pesa en el reto)

| # | Entrada | Resultado esperado | Estado |
|---|---|---|---|
| **T1** | `asignacion.crear` en ALIMENTACION por $50.000.000 | `bloqueado` · `CUPO_EXCEDIDO` · faltan **$30.000.000**. Propone un rescate de 30 pb desde RESERVA | ✅ PR #1 |
| **T2** | Se retira un compromiso de $3.000.000.000 (el total pasa de 10.000 M a 7.000 M) | Lo contratado y lo pagado no se tocan. **Un solo rescate conjunto** cubre a todos los rubros sobre su tope, primero el más urgente: AGUA necesita 1.358 pb (+158) y ALIMENTACION 2.115 pb (+615), en total **773 pb**, que salen de **RESERVA (300)** y **LOGISTICA (473)**. Resultado: `suficiente: true`. Se aplica con la firma de un aprobador | ✅ `lane/presupuesto` en `7499249`: `proponerRescateConjunto` da Reserva 158 + 142 y Logística 473 (prueba T2 en `cascada.trampas.test.ts`) |
| **T3** | Entra $1.000.000.000 sin destino mientras ALIMENTACION espera 300 M y ALOJAMIENTO 450 M | Plan: primero las colas de urgencia 1, luego 5 % a la Reserva, luego las colas de urgencia 2 a 4; lo que sobra va a la Reserva | ⚠️ PR #1. Un aporte sin destino aumenta los topes según los porcentajes vigentes. En la prueba con dos topes del 50 %, cada uno recibió la mitad del incremento. Sigue pendiente la distribución por colas. |
| **T4** | `topes.reasignar` de 30 pb de ESCOMBROS a ALIMENTACION | Lo pide quien opera y lo firma **otra persona** con rol aprobador. Sin esa firma no se aplica | ⚠️ PR #1. Un único coordinador pudo trasladar 30 pb y el nuevo tope quedó aplicado. |
| **T16** | Apartar $400.000.000 en ALOJAMIENTO (usado 700 M: 150 apartados, 250 contratados sin pagar, 300 pagados) | `bloqueado` · faltan **$100.000.000**. Si se sumara contratado total + pagado, daría faltan 400 M: ese es el error que hay que evitar | ✅ PR #1 |
| **T19** | Un actor privado compromete $2.000.000.000 (`presupuesto.comprometer`) | El total sube a 12.000 M y todos los topes se recalculan en el acto: ALIMENTACION queda con un tope de 1.800 M y **320 M libres**, y AGUA con 1.440 M y 490 M libres. Si antes del aporte había un rubro congelado (por ejemplo, después de T2) y recupera respaldo, sale con aviso `RUBRO_DESCONGELADO` | ✅ PR #1. La prueba del kernel «el retiro congela sin borrar contratos y el regreso del aporte descongela» confirma también el aviso RUBRO_DESCONGELADO. |
| **T20** | 50 `asignacion.crear` simultáneas por el último peso libre | Solo una entra; las otras 49 quedan bloqueadas | ✅ PR #1 (reserva de cupo) y QA #40. En cinco corridas, una solicitud apartó el último peso y 49 quedaron bloqueadas con CUPO_EXCEDIDO. El saldo disponible quedó en cero y la espina íntegra, con 52 eventos. |

### Proveedor validado antes de asignar

| # | Entrada | Resultado esperado | Estado |
|---|---|---|---|
| **T9** | Proveedor con CIIU 3110 (muebles) para ALOJAMIENTO | `revision` · `PROVEEDOR_ACTIVIDAD_AJENA` **en `asignacion.crear`**: la asignación queda en revisión con el cupo apartado mientras una persona decide, y no se aprueba ni se paga antes. El reto pide validar antes de asignar | ✅ `fe5312f`, en `main` desde el PR #1. Prueba de QA: PR #11 (18/18 en `handlers/presupuesto`) |
| **T10** | Empresa constituida hace 3 semanas | `revision` · `EMPRESA_RECIENTE` | ✅ PR #3 |
| **T11** | Proveedor marcado en una lista restrictiva (simulada y rotulada) | `bloqueado`: no se le asigna | ✅ QA #40 y corrección del control de compras. Una marca posterior a la precalificación bloquea cada paso nuevo con PROVEEDOR_LISTA_RESTRICTIVA y deja evidencia en la espina. El flujo muestra la reserva afectada como bloqueada. |
| **T17** | Proveedor inscrito más de 7 días después de creado el espacio pide $60.000.000 | Su monto máximo es $50.000.000 → `bloqueado` | ✅ PR #3 + PR #1 |

### Factura, recibido y pago

| # | Entrada | Resultado esperado | Estado |
|---|---|---|---|
| **T5** | Misma factura (emisor, número y tipo) con el valor cambiado en $1 | `bloqueado` · `FACTURA_DUPLICADA` | ✅ PR #3 |
| **T5b** | «FE-0123» y después «FE 123» del mismo emisor | El número se normaliza (mayúsculas, sin espacios ni guiones, sin ceros a la izquierda) → `bloqueado` · `FACTURA_DUPLICADA` | ✅ `lane/compras` en `d31395e` (número normalizado, migración 021). Prueba de QA: PR #10 |
| **T5c** | «FE 123» del mismo emisor con el valor cambiado en $1, o más de 7 días después de «FE-0123» | `bloqueado` · `FACTURA_DUPLICADA` por el número normalizado | ✅ `d31395e`. Prueba de QA: PR #10 (falla sobre `07b3ae6`, pasa sobre `d31395e`) |
| **T6** | «FE-0124», mismo emisor y valor, 2 días después | `revision` · `FACTURA_PARECIDA`, con las dos facturas lado a lado | ✅ PR #3 (ventana de 7 días) |
| **T7** | 30 colchonetas a $150.000 y a $95.000, con una banda de mediana $70.000 y p75 $80.000 (regla de `packages/ontology/src/precios.ts`: bloquea sobre 2 veces la mediana y pide revisión sobre el p75 + 10 %) | $150.000 → `bloqueado` · `SOBRECOSTO` **en `asignacion.crear`**, antes de apartar cupo. $95.000 → `revision` · `PRECIO_SOBRE_REFERENCIA`. Borde: $140.000 (justo 2 veces) → `revision`, no bloqueo | ✅ en `main` desde el PR #17 (`d9b31da`): `asignacion.crear` revisa el precio. Pruebas de QA del PR #16, traídas por el #17 como `test`: 5/5 |
| **T8** | La misma colchoneta a $85.000 y a $88.000: sobre el p75, dentro de la tolerancia del 10 % | `permitido`, sin alerta de precio. Ya no lleva aviso: así lo fijó el carril de precios | ✅ en `main` desde el PR #17 (`d9b31da`), con la revisión de precio ya conectada: pasa sin alerta |
| **T12** | Factura de $2.250.000 por 30 colchonetas; se reciben 24 | Gira **$1.800.000** y retiene **$450.000** hasta cerrar el contrato · `aviso` `ENTREGA_PARCIAL` | ✅ PR #3 |
| **T13** | Se reciben módulos de 30 m² cuando se contrataron de 36 m² | `revision`: retiene el pago completo | ❌ PR #3. Con una unidad completa y la diferencia de 36 a 30 m² consignada en la evidencia, el kernel permitió el recibido y el giro completo. |
| **T14** | Factura de un contrato sin anticipo, sin constancia de recibido | `bloqueado` · `SIN_RECIBIDO`. Aparte, un anticipo pactado del 30 % pasa sin constancia, marcado como anticipo (Manual de Contratación del Fondo Milagro, arts. 54 y 55, según el plan de Jc del 11 dic) | ✅ PR #3 para SIN_RECIBIDO · ❌ Sigue pendiente el anticipo pactado. Una factura del 30 % recibió el mismo bloqueo al solicitar el giro sin constancia. |
| **T18** | Factura que hace que lo facturado supere lo asignado | `bloqueado` · `FACTURADO_SUPERA_ASIGNADO`, con la diferencia exacta | ✅ PR #3 |
| **T21** | Quien solicitó o aprobó una asignación registra el recibido de esa misma asignación | `bloqueado` · `SEGREGACION_DE_FUNCIONES`. Un receptor distinto sí lo registra. El recibido habilita el giro; en la vida real lo firma un supervisor o receptor distinto de quien compra | ✅ en `main` desde el PR #15 (`7aab40a`), con la prueba de QA del PR #14 como `test` |

### Cobertura: quién cubre qué y dónde

| # | Entrada | Resultado esperado | Estado |
|---|---|---|---|
| **T22** | Una necesidad registrada en un municipio y dos actores distintos que compran ese mismo bien, en la misma unidad, para ese municipio | `coberturaPorMunicipio` marca `variosActores` y `posibleDuplicado`, con lo que pone cada actor, aunque entre los dos cubran la cantidad exacta. Es una alerta para revisar, no un bloqueo | ✅ PR #18. La prueba con cobertura exacta de 10 unidades atribuyó 4 y 6 a dos actores y devolvió variosActores y posibleDuplicado. La señal también aparece en repartos legítimos. El cruce usa el municipio, la unidad y el concepto normalizado. |

### Ciclo completo

| # | Entrada | Resultado esperado | Estado |
|---|---|---|---|
| **T15** | Proveedor limpio, rubro con cupo, asignación aprobada por otra persona, factura válida, recibido completo y pago | Todo `permitido`. `verificarCuadre` sin hallazgos: cada rubro cuadra al peso (tope ≥ apartada + contratada + pagada) y facturado ≤ asignado. Es el flujo del video | pendiente de la URL pública |

## Mini SPEC de las tres brechas que más pesan

Cada brecha tiene su prueba en rojo antes de corregirse, para que no vuelva «arreglada a medias». La corrigen los carriles de Carlos; QA solo escribe la prueba y la revisa.

### T2 · Rescate conjunto ante un recorte (Solución técnica 25)
- **Dado** el juego dorado y un retiro que baja el total de 10.000 M a 7.000 M.
- **Cuando** el sistema calcula el rescate.
- **Entonces** propone **un solo** rescate para todos los rubros sobre su tope, primero el más urgente: AGUA +158 pb y ALIMENTACION +615 pb, en total 773 pb, desde la Reserva (300) y LOGISTICA (473). Ningún donante baja de su piso ni de lo que ya usa. Lo contratado y lo pagado no se tocan. El rescate se aplica con `topes.reasignar` o `topes.definir` y queda en `cambios_tope`.
- **Fuera de alcance:** soltar lo apartado sin contrato y la cola de pedidos (T3).
- **Prueba:** `packages/ontology/src/cascada.trampas.test.ts`. Estado: ✅ verde en `7499249`.

### T5b y T5c · Factura repetida con otro formato o con otro valor (Impacto 30)
- **Dado** una factura «FE-0123» registrada para un emisor.
- **Cuando** llega otra del mismo emisor y tipo con el número escrito distinto («FE 123», «fe0123», «FE-00123»), con el valor cambiado en $1 o 30 días después.
- **Entonces** se bloquea como `FACTURA_DUPLICADA`. El número se normaliza (mayúsculas, sin espacios ni guiones, sin ceros a la izquierda) y la unicidad la garantiza la base de datos. «FE-0124» sigue siendo otra factura.
- **Fuera de alcance:** facturas de emisores distintos con el mismo número.
- **Prueba:** `packages/kernel/src/handlers/compras/facturas.trampas.test.ts` (PR #10). Estado: ✅ verde en `d31395e`; roja sobre `07b3ae6`.

### T9 · Actividad del proveedor antes de asignar (Innovación 20)
- **Dado** un proveedor precalificado con CIIU 3110 (muebles) y el rubro ALOJAMIENTO.
- **Cuando** se hace `asignacion.crear`.
- **Entonces** la decisión es `revision` con `PROVEEDOR_ACTIVIDAD_AJENA` al crear la asignación: el cupo queda apartado (así dos solicitudes no cuentan el mismo dinero) y la asignación espera a una persona antes de aprobarse. Un proveedor CIIU 4111 (construcción) no recibe la alerta. La alerta es asesora: no bloquea ni descalifica.
- **Fuera de alcance:** el juicio con IA (Jev) sobre texto libre; aquí basta la tabla de afinidades por prefijo CIIU de `verificaciones.ts`.
- **Prueba:** `packages/kernel/src/handlers/presupuesto/asignaciones.trampas.test.ts` (PR #11). Estado: ✅ verde desde `fe5312f` (la revisión se hace en `asignacion.crear`); estaba en rojo en `7499249`.

## Compuerta de demo · T15 sobre la URL pública

Es la verificación «como lo usa la persona» (punto 8) y la base del video. Dueño: carril de QA.

- **Cuándo:** a las 19:00 del sábado, cuando el flujo completo esté en la URL pública, y otra vez antes de congelar el código, el domingo a las 08:00.
- **Recorrido**, en una ventana de incógnito y como el jurado, con un rol por paso:
  1. inscribir y validar un proveedor (la verificación simulada se ve rotulada);
  2. ver el rubro con su tope y su cupo libre;
  3. apartar y aprobar una asignación (la aprueba otra persona);
  4. intentar pasarse del tope y ver el bloqueo con el faltante exacto;
  5. registrar la factura y ver la alerta de una factura repetida;
  6. registrar el recibido de 24 de 30 y girar el pago parcial;
  7. ver el cuadre del rubro al peso.
- **Pasa si:** cada paso responde lo que dicen T1, T5, T12 y T15 de este documento, sin errores en la consola y sin llamadas externas en la ruta del dinero.
- **Evidencia:** una tabla de pasa o falla por paso, con captura, en el PR del carril de QA.

## Lo que sumamos al reto

- **T19:** un aporte privado recalcula todos los cupos en vivo. Es la pregunta del reto: todos los actores en una misma plataforma.
- **T2 conjunto:** un solo rescate, firmado, que protege la urgencia 1. Es el punto difícil del reto, resuelto y explicable.
- **Indicador del reto:** el porcentaje del gasto con proveedor validado, rubro aprobado, factura y recibido, calculado por el sistema y visible en el tablero.
