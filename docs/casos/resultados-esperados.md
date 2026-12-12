# Resultados esperados · casos T1 a T20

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
| **T2** | Se retira un compromiso de $3.000.000.000 (el total pasa de 10.000 M a 7.000 M) | Lo contratado y lo pagado no se tocan. **Un solo rescate conjunto** cubre a todos los rubros sobre su tope, primero el más urgente: AGUA necesita 1.358 pb (+158) y ALIMENTACION 2.115 pb (+615), en total **773 pb**, que salen de **RESERVA (300)** y **LOGISTICA (473)**. Resultado: `suficiente: true`. Se aplica con la firma de un aprobador | ⚠️ PR #1: cada rubro calcula su rescate por separado y entre los dos piden 458 pb de una Reserva de 300 |
| **T3** | Entra $1.000.000.000 sin destino mientras ALIMENTACION espera 300 M y ALOJAMIENTO 450 M | Plan: primero las colas de urgencia 1, luego 5 % a la Reserva, luego las colas de urgencia 2 a 4; lo que sobra va a la Reserva | ⚠️ PR #1: reparte en proporción. Decisión del equipo |
| **T4** | `topes.reasignar` de 30 pb de ESCOMBROS a ALIMENTACION | Lo pide quien opera y lo firma **otra persona** con rol aprobador. Sin esa firma no se aplica | ⚠️ PR #1: un coordinador solo lo aplica |
| **T16** | Apartar $400.000.000 en ALOJAMIENTO (usado 700 M: 150 apartados, 250 contratados sin pagar, 300 pagados) | `bloqueado` · faltan **$100.000.000**. Si se sumara contratado total + pagado, daría faltan 400 M: ese es el error que hay que evitar | ✅ PR #1 |
| **T19** | Un actor privado compromete $2.000.000.000 (`presupuesto.comprometer`) | El total sube a 12.000 M y todos los topes se recalculan en el acto: ALIMENTACION queda con un tope de 1.800 M y **320 M libres**, y AGUA con 1.440 M y 490 M libres. Si antes del aporte había un rubro congelado (por ejemplo, después de T2) y recupera respaldo, sale con aviso `RUBRO_DESCONGELADO` | ✅ PR #1 en el cálculo; el aviso del kernel sin correr |
| **T20** | 50 `asignacion.crear` simultáneas por el último peso libre | Solo una entra; las otras 49 quedan bloqueadas | ⚠️ PR #1 trae una prueba con 2 solicitudes, sin correr aquí (falta base de datos); falta la de 50 |

### Proveedor validado antes de asignar

| # | Entrada | Resultado esperado | Estado |
|---|---|---|---|
| **T9** | Proveedor con CIIU 3110 (muebles) para ALOJAMIENTO | `revision` · `PROVEEDOR_ACTIVIDAD_AJENA` **en `asignacion.crear`, antes de apartar cupo**. El reto pide validar antes de asignar | ⚠️ PR #3: salta al facturar |
| **T10** | Empresa constituida hace 3 semanas | `revision` · `EMPRESA_RECIENTE` | ✅ PR #3 |
| **T11** | Proveedor marcado en una lista restrictiva (simulada y rotulada) | `bloqueado`: no se le asigna | ❌ |
| **T17** | Proveedor inscrito más de 7 días después de creado el espacio pide $60.000.000 | Su monto máximo es $50.000.000 → `bloqueado` | ✅ PR #3 + PR #1 |

### Factura, recibido y pago

| # | Entrada | Resultado esperado | Estado |
|---|---|---|---|
| **T5** | Misma factura (emisor, número y tipo) con el valor cambiado en $1 | `bloqueado` · `FACTURA_DUPLICADA` | ✅ PR #3 |
| **T5b** | «FE-0123» y después «FE 123» del mismo emisor | El número se normaliza (mayúsculas, sin espacios ni guiones, sin ceros a la izquierda) → `bloqueado` · `FACTURA_DUPLICADA` | ❌ PR #3: el número no se normaliza. Con el mismo valor y hasta 7 días cae en revisión (`FACTURA_PARECIDA`), pero ver T5c |
| **T5c** | «FE 123» del mismo emisor con el valor cambiado en $1, o más de 7 días después de «FE-0123» | `bloqueado` · `FACTURA_DUPLICADA` por el número normalizado | ❌ PR #3: se registra sin ninguna alerta y se puede pagar |
| **T6** | «FE-0124», mismo emisor y valor, 2 días después | `revision` · `FACTURA_PARECIDA`, con las dos facturas lado a lado | ✅ PR #3 (ventana de 7 días) |
| **T7** | Almuerzo a $120.000 contra su banda de precios | `revision`: muy por encima de la mediana; no se asigna sin justificación. La mediana y el p75 los fija el carril de precios | carril `lane/precios`, banda por definir |
| **T8** | Almuerzo a $19.500, por encima del p75 | `aviso`: pasa con una nota | carril `lane/precios`, banda por definir |
| **T12** | Factura de $2.250.000 por 30 colchonetas; se reciben 24 | Gira **$1.800.000** y retiene **$450.000** hasta cerrar el contrato · `aviso` `ENTREGA_PARCIAL` | ✅ PR #3 |
| **T13** | Se reciben módulos de 30 m² cuando se contrataron de 36 m² | `revision`: retiene el pago completo | ❌ |
| **T14** | Factura de un contrato sin anticipo, sin constancia de recibido | `bloqueado` · `SIN_RECIBIDO`. Aparte, un anticipo pactado del 30 % pasa sin constancia, marcado como anticipo (Manual de Contratación del Fondo Milagro, arts. 54 y 55, según el plan de Jc del 11 dic) | ✅ el bloqueo · ❌ el anticipo |
| **T18** | Factura que hace que lo facturado supere lo asignado | `bloqueado` · `FACTURADO_SUPERA_ASIGNADO`, con la diferencia exacta | ✅ PR #3 |

### Ciclo completo

| # | Entrada | Resultado esperado | Estado |
|---|---|---|---|
| **T15** | Proveedor limpio, rubro con cupo, asignación aprobada por otra persona, factura válida, recibido completo y pago | Todo `permitido`. `verificarCuadre` sin hallazgos: cada rubro cuadra al peso (tope ≥ apartada + contratada + pagada) y facturado ≤ asignado. Es el flujo del video | pendiente de la URL pública |

## Lo que sumamos al reto

- **T19:** un aporte privado recalcula todos los cupos en vivo. Es la pregunta del reto: todos los actores en una misma plataforma.
- **T2 conjunto:** un solo rescate, firmado, que protege la urgencia 1. Es el punto difícil del reto, resuelto y explicable.
- **Indicador del reto:** el porcentaje del gasto con proveedor validado, rubro aprobado, factura y recibido, calculado por el sistema y visible en el tablero.
