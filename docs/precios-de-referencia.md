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

El catálogo está en `packages/kernel/src/precios/catalogo.ts`. Una sola
función, `clasificarItem`, decide si un texto es un ítem. Juzga igual el
concepto de una asignación (`normalizarItem`) y la descripción de cada fila de
la fuente (`aceptaDescripcion` exige que el resultado sea ese ítem), así que lo
que entra a una banda es exactamente lo que después se compara con ella.

La regla solo dice "sí" cuando no queda nada sin explicar:

1. **Ruido de catálogo fuera.** Se quitan patrones estructurales, iguales en
   los dos caminos: el código de línea al inicio ("GSF01 -", "ate01C4S4-080",
   "C2_EMER_Z1_2"), el número de ítem ("2. "), `cod:` y `REF:` con su código,
   identificadores de 6 o más cifras, "ZONA 1", "REGION 2", "PL", un año
   20xx y frases de cobertura ("TODAS LAS REGIONES").
2. **Medidas exactas.** Se leen las medidas con separador de miles ("1.500 GR"
   son 1500 g) y deben ser exactamente la presentación del ítem: 500 g para el
   arroz, 600 ml para el agua, 80 o 90 × 190 (con grosor hasta 20 cm) para la
   colchoneta, 300 g (y como mucho un tamaño) para la cobija, ninguna para kits
   y botiquines. Otra medida, como kg, litros o libras, y no hay coincidencia.
3. **Vocabulario cerrado.** Lo que queda son palabras. Todas deben estar en el
   vocabulario del ítem o en una lista corta de palabras neutras ("de", "en",
   "con", "para", "tipo", "unidad"…). Un número suelto o una palabra
   desconocida, y no hay coincidencia. El vocabulario no lleva marcas: los
   nombres que trae la fuente no se copian al repositorio.
4. **El bien va primero.** El texto empieza por el sustantivo del ítem:
   "MORRAL PARA BOTIQUIN TIPO A" es un morral.
5. **Sin ambigüedad.** Un texto que sirve para dos ítems no es ninguno.

Lo demás queda sin referencia. Es la dirección segura: una comparación perdida
es aceptable, un SOBRECOSTO falso sobre un precio justo no.

Cada ítem forma banda solo en la unidad de la fuente que es su presentación:
agua por `Caja`, lo demás por `Unidad`. Las filas aceptadas en otra unidad se
guardan en ClickHouse, pero no forman banda.

Paso 1 del ensayo (filas desde 2023-01-01):

| Ítem | Prefiltro SoQL | Rechazadas por la regla | Aceptadas |
|---|---|---|---|
| agua_pet_600ml | 430 | 430 | 0 |
| arroz_500g | 249 | 130 | 119 |
| colchoneta_190cm | 354 | 108 | 246 |
| cobija_300g | 127 | 8 | 119 |
| kit_aseo | 666 | 27 | 639 |
| botiquin_tipo_a | 119 | 45 | 74 |
| botiquin_tipo_b | 101 | 37 | 64 |

**El agua queda sin banda.** Todas sus filas por caja nombran una marca, y una
marca no entra al vocabulario. Un precio de agua queda sin referencia: no se
compara, pero tampoco se bloquea.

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
| `sin_referencia` | No hay banda o tiene menos de `MIN_FILAS_REFERENCIA` (30) filas. Nunca es alarma. |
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

- `normalizarItem(concepto)` lleva el concepto libre a una clave con las
  mismas reglas que filtran la fuente, sin modelos. Exige la presentación:
  "Arroz 500 kg", "Tanque de agua de 600 litros", "Manta geotextil" o
  "Colchonetas para albergue" (sin medidas) devuelven `null`, es decir, sin
  referencia. Lo ambiguo también devuelve `null`.
- `normalizarUnidad(texto)` lleva "UND" o "Unidades" a `unidad`.
- `buscarBanda(tx, itemClave, unidad)` lee la banda dentro de la transacción.
- `listarBandas()` lista todas para la interfaz.

Para `asignacion.crear`: si la asignación trae `precio_unitario_cop` y
`unidad`, `normalizarItem(concepto)` + `normalizarUnidad(unidad)` +
`buscarBanda(tx, …)` + `evaluarPrecio` + `alertaDePrecio`; un `bloqueo` da
`decision: "bloqueado"`.

## Límites

- Es la Tienda Virtual del Estado, no todo SECOP: compras por acuerdo marco y
  grandes superficies. Una compra de emergencia directa puede tener costos de
  transporte que el catálogo no tiene.
- Los precios no están ajustados por inflación; van de 2023 a 2026.
- La unidad de la fuente es inconsistente. La "caja" de agua no dice cuántas
  botellas trae; por eso el agua solo se compara por caja.
- Algunas bandas mezclan presentaciones: la cobija de 300 g junta tamaños
  distintos, y el kit de aseo junta versiones de hombre y de mujer con
  distinto número de elementos.
- El vocabulario cerrado deja fuera filas buenas que nombran una marca (todo
  el agua, buena parte del arroz). Es el costo de no copiar nombres de la
  fuente y de no aceptar palabras desconocidas.
- `normalizarItem` reconoce solo los siete ítems del catálogo. Todo lo demás
  queda sin referencia, que es lo correcto: un precio sin comparación honesta
  no se juzga.
