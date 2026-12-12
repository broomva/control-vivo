# Precios de referencia (sobrecosto)

Control Vivo detiene una compra con sobrecosto antes de girar el dinero. Para
eso compara el precio unitario de una asignación con lo que el Estado pagó
por el mismo ítem en compras públicas reales. Este documento dice qué se
cargó, de dónde, cómo se calculan las bandas y dónde no alcanzan.

## Diseño

PostgreSQL decide; ClickHouse solo calcula (regla 7 de `AGENTS.md`).

```
datos.gov.co (Socrata)  →  ClickHouse control_vivo.compras_items   (filas crudas)
                        →  ClickHouse control_vivo.bandas_precio   (vista: bandas)
                        →  PostgreSQL precios_referencia           (copia de las bandas)
                        →  evaluarPrecio() dentro de la transacción de la acción
```

El control lee solo `precios_referencia`, dentro de la transacción de la
acción. Si ClickHouse o datos.gov.co no responden, siguen valiendo las
últimas bandas cargadas.

`bun run db:precios` corre los cuatro pasos contra los servicios reales.
Necesita la migración `040_precios_referencia.sql` en el esquema de destino.
En la base compartida la aplica quien fusiona, con `bun run db:migrate`; un
carril no migra la base compartida. `bun run db:precios:migrar` aplica solo
las 04x a un esquema propio (`CONTROL_VIVO_SCHEMA`) para probar.

## Fuente

Todas las cifras de este documento las imprimió `bun run db:precios -- --ensayo`
(pasos 0 y 1, sin escrituras) el 2026-12-12, con la regla vigente. Las bandas
se calculan con `bun run db:precios` cuando se fusiona; sus cifras no se
copian aquí hasta esa corrida.

| Conjunto | Id | Uso |
|---|---|---|
| TVEC - Compras por item | `3hdv-smhz` | Una fila por ítem de orden de compra de la Tienda Virtual del Estado Colombiano: descripción del ítem, `price` (precio unitario), `qty`, `unidad_de_medida`, fecha, orden. Paso 0: 1518009 filas, fechas 2013-10-17 a 2026-12-01. |
| Tienda Virtual del Estado Colombiano - Consolidado | `rgxm-mmea` | Una fila por orden. Solo completa entidad y departamento. Paso 0: 169444 filas. |

Es un precio unitario de verdad (precio por ítem de una orden), no un total
de contrato. Por eso no hizo falta caer a la comparación por familia UNSPSC
de los contratos de SECOP II.

Solo se cargan compras desde el **2023-01-01**. No se ajusta por inflación:
cada banda dice las fechas que cubre.

Los nombres de proveedores no se descargan. La entidad compradora y el
departamento quedan solo en ClickHouse; a PostgreSQL y al repositorio solo
llegan las bandas.

## Ítems

El catálogo está en `packages/kernel/src/precios/catalogo.ts`; la regla, en
una tabla curada en `packages/kernel/src/precios/descripciones.ts`. Una sola
búsqueda, `clasificarItem`, decide si un texto es un ítem. Juzga igual el
concepto de una asignación (`normalizarItem`) y la descripción de cada fila de
la fuente (`aceptaDescripcion` exige que el resultado sea ese ítem), así que lo
que entra a una banda es exactamente lo que después se compara con ella.

**La regla:** después de una normalización fija que no quita nada
(minúsculas, sin tildes, cada tramo de separadores a un espacio, sin espacios
en los extremos), el texto entero debe ser literalmente igual a una entrada de
la tabla `descripción normalizada → clave de ítem`. No se quitan códigos,
años, palabras vacías ni medidas, y no se interpreta nada. Lo que no está en
la tabla queda sin referencia.

Separadores son solo los signos de puntuación del catálogo: espacio, guiones,
`_ . , : ; / * ( ) " ' #` y los restos de codificación de la fuente (controles
U+0080 a U+009F). Un signo que dice algo del bien (`+`, `×`, `½`, `²`, `%`,
`°`…) o un número partido por coma, punto o barra ("9,5", "1.500", "1/2") deja
el texto sin referencia en vez de volverse espacio, para que dos descripciones
distintas nunca caigan en la misma entrada. Con esta regla la descarga acepta
exactamente las mismas filas que antes.

Una prueba agrega un token ("x 6 unidades", "n95 +", "2000", "hombre" y el
ruido de catálogo "gsf02 cod 900000001"), separado por un espacio, antes y
después de cada entrada y exige que ninguna coincida: falla si alguien vuelve
a quitar algo.

**Cómo se armó la tabla.** Se listaron las descripciones normalizadas
distintas de las filas reales del prefiltro (desde 2023, en la unidad de la
banda) y una persona las leyó una por una. Entra solo la que quien la lee
llamaría exactamente ese bien en esa presentación. Quedaron fuera las que
nombran una marca (los nombres de la fuente no se copian al repositorio),
pacas y paquetes, otros pesos y tamaños, combos con almohada o sábana, kits
familiares o de otro uso, gabinetes, accesorios "para" el bien y textos
ambiguos como "GSF01 KIT DE ASEO" a secas. Cambiarla es agregar o quitar
líneas en ese archivo, revisadas a ojo.

Por eso un concepto libre como "Kit de aseo personal para mujer" o "Botiquín
tipo A" hoy queda sin referencia: solo coincide la descripción del catálogo de
la Tienda Virtual, tal como la escribe la fuente.

Cada ítem forma banda solo en la unidad de la fuente que es su presentación:
agua por `Caja`, lo demás por `Unidad`. Las filas aceptadas en otra unidad se
guardan en ClickHouse, pero no forman banda.

Paso 1 del ensayo (filas desde 2023-01-01):

| Ítem | Descripciones en la tabla | Prefiltro SoQL | Rechazadas | Aceptadas | En la unidad de la banda |
|---|---|---|---|---|---|
| agua_pet_600ml | 0 | 430 | 430 | 0 | 0 |
| arroz_500g | 2 | 249 | 131 | 118 | 67 |
| colchoneta_190cm | 55 | 354 | 141 | 213 | 213 |
| cobija_300g | 5 | 127 | 23 | 104 | 104 |
| kit_aseo | 21 | 666 | 18 | 648 | 648 |
| botiquin_tipo_a | 18 | 119 | 38 | 81 | 81 |
| botiquin_tipo_b | 17 | 101 | 35 | 66 | 66 |

**El agua queda sin banda.** Todas sus descripciones por caja nombran una
marca, y una marca no entra a la tabla. Un precio de agua queda sin
referencia: no se compara, pero tampoco se bloquea.

La descarga pide páginas de 1 000 filas y para en `MAX_PAGINAS` (100) por
ítem. Si llega al tope sin una página corta, aborta con error antes de tocar
ClickHouse o PostgreSQL.

### Descartados

| Ítem | Por qué |
|---|---|
| Carpas o alojamiento temporal | Las filas mezclan carpas plegables, kioscos de varios tamaños y sobrecarpas, sin una presentación común. |
| Horas de maquinaria para escombros | La Tienda Virtual vende la máquina, no la hora: la búsqueda no encontró filas de alquiler por hora. |
| Kits o mercados alimentarios | Muy pocas filas, y "MERCADO" trae juguetes y cajas vacías. Se usa el arroz de 500 g como ítem básico de alimentación. |
| Medicamentos | No se exploraron en la búsqueda acotada de 20 minutos. Los botiquines tipo A y B cubren primeros auxilios. |

## Cómo se calcula una banda

En ClickHouse, vista `control_vivo.bandas_precio`, por (conjunto, ítem,
unidad):

1. Se toman las filas con precio mayor que cero y una unidad que forma banda.
2. **Regla de atípicos: cercas de Tukey.** Con q1 y q3 de todas las filas del
   mismo conjunto, ítem y unidad se descarta lo que cae fuera de
   `[q1 − 1,5·(q3 − q1), q3 + 1,5·(q3 − q1)]`, con división entera. El paso
   3 de `bun run db:precios` imprime el mínimo y el máximo crudos de cada
   banda junto a lo que queda.
3. Con lo que queda: n, p25, mediana, p75 y las fechas de la primera y la
   última compra. Los cuantiles son exactos y sin interpolar
   (`quantileExact`): el valor observado en la posición ⌊q·n⌋ de la lista
   ordenada. Con n par, la mediana es el elemento superior del centro.

El precio de la fuente llega como decimal ("74233.399999999994"). Se redondea
a peso entero, la mitad hacia arriba, con aritmética de texto y `bigint`
(`pesosDesdeDecimal`), nunca con flotantes.

La carga se puede repetir. Cada corrida **reemplaza** las filas del conjunto
en ClickHouse: borra las del conjunto (`ALTER TABLE … DELETE`, síncrono) y
luego inserta, así que una fila que un filtro más estricto ya no trae deja de
pesar. En PostgreSQL, las bandas de una fuente se reemplazan en una sola
transacción; mientras ClickHouse recarga, PostgreSQL sigue con las anteriores.

## El control

`evaluarPrecio({ precioUnitarioCop, banda })` en
`packages/ontology/src/precios.ts`, aritmética entera:

| Resultado | Cuándo |
|---|---|
| `sin_referencia` | No hay banda o tiene menos de `MIN_FILAS_REFERENCIA` (30) filas. No es bloqueo; en `asignacion.crear`, un ítem de la tabla lleva `PRECIO_SIN_COMPARAR` (ver abajo). |
| `bloqueo`, código `SOBRECOSTO` | Precio mayor que la mediana × `MULTIPLO_SOBRECOSTO_BPS` (20 000 pb = 2×). |
| `revision`, código `PRECIO_SOBRE_REFERENCIA` | Precio mayor que el p75 × (1 + `TOLERANCIA_SOBRE_P75_BPS`) (1 000 pb = 10 %). |
| `dentro` | Lo demás. |

Los tres números son parámetros de política de la demostración: en operación
los fija el coordinador. Los umbrales se redondean hacia abajo y las pruebas
los recorren peso a peso.

Cada resultado trae una frase en español y los números que la sostienen
(precio, mediana, p25, p75, veces la mediana, n, fuente y fechas).
`alertaDePrecio` lo convierte en la `Alerta` que devuelve un handler. La
forma de la frase (con números de prueba, no de la fuente):

> Sobrecosto: $23.456 por unidad de kit de aseo personal es 2,34 veces la
> mediana de $10.000 (p75 $12.000; 40 compras de «…» entre … y …, datos.gov.co …).
> Supera 2,00 veces la mediana.

En el kernel (`packages/kernel/src/precios/`):

- `normalizarItem(concepto)` busca el concepto normalizado en la misma tabla
  que filtra la fuente, sin modelos. Lo que no está letra por letra devuelve
  `null`, es decir, sin referencia: "Arroz 500 kg", "N95 + KIT DE ASEO" o
  "Colchonetas 80 x 190 cm x 6 unidades".
- `normalizarUnidad(texto)` lleva "UND" o "Unidades" a `unidad`.
- `buscarBanda(tx, itemClave, unidad)` lee la banda dentro de la transacción.
- `listarBandas()` lista todas para la interfaz.

En `asignacion.crear` (`packages/kernel/src/handlers/presupuesto/asignaciones.ts`)
el control corre dentro de la transacción de la acción, sin red, después de
los controles de cupo y proveedor y antes de escribir.

**La regla:** si `normalizarItem(concepto)` reconoce el concepto (está en la
tabla curada), la asignación se compara con su banda o lleva una alerta que
dice por qué no se pudo comparar. Dejar un campo en blanco nunca apaga el
control para un ítem listado. Un concepto que no está en la tabla no se juzga
por precio: sin referencia y sin alarma.

1. **Precio unitario: siempre del dinero que se aparta.** El precio que se
   compara es monto × 1 000 / cantidad en milésimas (la cantidad tiene hasta
   tres decimales), entero y hacia abajo, sin flotantes. El
   `precioUnitarioCop` declarado nunca se compara: solo debe cuadrar con monto
   y cantidad (`MONTO_NO_CUADRA`), y el contrato rechaza un precio de cero.
   Sin `cantidad` no hay precio que comparar. La alerta lleva
   `precioDerivado: true`, el monto y la cantidad.
2. **Unidad.** `normalizarUnidad(unidad)`: "UND", "Und.", "ud", "uds",
   "unds", "Unidades"… son `unidad`.
3. **Comparación.** `buscarBanda(tx, ítem, unidad)` + `evaluarPrecio` +
   `alertaDePrecio`.

| Resultado | Efecto |
|---|---|
| `bloqueo` | `decision: "bloqueado"` con `SOBRECOSTO`. No se escribe la asignación ni cambia el cupo apartado; el intento queda en la espina. |
| `revision` | La asignación se aparta con `PRECIO_SOBRE_REFERENCIA` (`decision: "revision"`). |
| `dentro` | Nada cambia. |
| No se pudo comparar: falta la unidad o no se reconoce, falta la cantidad o es cero, no hay banda en esa unidad o tiene menos de 30 compras | No se bloquea (una compra urgente no se detiene por un detalle del formulario). La asignación se aparta con `PRECIO_SIN_COMPARAR`, nivel revisión, con un mensaje que nombra lo que falta. Se guarda como las demás alertas. |

En simulación corre el mismo código en una transacción que se revierte, así
que muestra las mismas alertas que la confirmación.

## Límites

- Es la Tienda Virtual del Estado, no todo SECOP: compras por acuerdo marco y
  grandes superficies. Una compra de emergencia directa puede tener costos de
  transporte que el catálogo no tiene.
- Los precios no están ajustados por inflación; van de 2023 a 2026.
- La unidad de la fuente es inconsistente. La "caja" de agua no dice cuántas
  botellas trae; por eso el agua solo se compara por caja.
- Algunas bandas mezclan presentaciones. Se dejan así y se revisan contra las
  bandas cargadas:
  - `colchoneta_190cm`: anchos de 80 y 90 cm, grosores de 8 a 14 cm, densidades
    distintas (D22 a D30) y telas distintas (vinílica, poliéster, impermeable);
  - `kit_aseo`: versiones de hombre y de mujer, y líneas básica, estándar,
    esencial y élite con distinto contenido;
  - `cobija_300g`: tamaños de 145 × 195 y 150 × 220 cm.
- La tabla deja fuera filas buenas que nombran una marca (todo el agua, buena
  parte del arroz) y toda variante que nadie leyó. Es el costo de no copiar
  nombres de la fuente y de no interpretar texto.
- `normalizarItem` reconoce solo las descripciones de la tabla, que son las
  del catálogo de la Tienda Virtual. Un concepto escrito a mano rara vez
  coincide y queda sin referencia, que es lo correcto: un precio sin
  comparación honesta no se juzga.
