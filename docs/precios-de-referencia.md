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

Todas las cifras de este documento las imprimió `bun run db:precios` en la
corrida del 2026-12-12. Las que no imprime el sistema no aparecen.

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

El catálogo está en `packages/kernel/src/precios/catalogo.ts`. Cada ítem
tiene:

- un **prefiltro SoQL** amplio (`LIKE`), que solo reduce la descarga;
- unas **reglas** (`reconoce` y `excluye`, expresiones regulares con límites
  de palabra sobre el texto normalizado) que deciden si una descripción de la
  fuente es de verdad el ítem (`aceptaDescripcion`). Son las mismas reglas con
  que `normalizarItem` reconoce el concepto de una asignación. La cantidad va
  pegada a su unidad ("500 g", "600 ml", "80 x 190"), así que "ARROZ X 5000
  GR", "PACA ARROZ 500gX25u", "BOTIQUIN TIPO BRIGADISTA" o "LIJA DE AGUA #600"
  no entran;
- las **unidades** de la fuente que forman banda. Solo una por ítem, la misma
  presentación: agua por `Caja`, lo demás por `Unidad`. Las filas en otras
  unidades se guardan en ClickHouse, pero no forman banda.

Paso 1 de la corrida (filas desde 2023-01-01):

| Ítem | Prefiltro SoQL | Rechazadas por descripción | Aceptadas |
|---|---|---|---|
| agua_pet_600ml | 430 | 144 | 286 |
| arroz_500g | 249 | 29 | 220 |
| colchoneta_190cm | 354 | 50 | 304 |
| cobija_300g | 127 | 7 | 120 |
| kit_aseo | 666 | 0 | 666 |
| botiquin_tipo_a | 119 | 0 | 119 |
| botiquin_tipo_b | 101 | 7 | 94 |

Pasos 2 y 3, en pesos (`crudo` es el mínimo y el máximo antes de descartar
atípicos):

| Ítem | Rubro semilla | Unidad | n | Descartadas | Crudo | p25 | Mediana | p75 | Fechas |
|---|---|---|---|---|---|---|---|---|---|
| agua potable en botella PET de 600 ml, sin gas | AGUA | caja | 224 | 0 | 21440 a 27200 | 21440 | 23040 | 25600 | 2023-01-04 a 2026-11-09 |
| arroz blanco en bolsa de 500 g | ALIMENTACION | unidad | 150 | 18 | 1574 a 12820 | 1851 | 2060 | 2169 | 2023-01-10 a 2026-11-05 |
| colchoneta de 80 a 90 × 190 cm | AYUDA_NO_ALIMENTARIA | unidad | 291 | 13 | 87696 a 519792 | 215080 | 255294 | 286900 | 2023-01-13 a 2026-12-01 |
| cobija de 300 g | AYUDA_NO_ALIMENTARIA | unidad | 112 | 8 | 17983 a 77231 | 19151 | 33773 | 38200 | 2023-01-13 a 2026-08-26 |
| kit de aseo personal (hombre o mujer) | AYUDA_NO_ALIMENTARIA | unidad | 624 | 42 | 2180 a 260015 | 24690 | 35541 | 37354 | 2023-02-10 a 2026-11-27 |
| botiquín de primeros auxilios tipo A | SALUD | unidad | 98 | 14 | 23528 a 2000000 | 166700 | 200000 | 245900 | 2023-02-02 a 2026-11-27 |
| botiquín de primeros auxilios tipo B | SALUD | unidad | 87 | 1 | 114835 a 1220940 | 672800 | 801800 | 962418 | 2023-03-15 a 2026-11-27 |

Sin banda quedaron, según el paso 2: 62 filas de agua que no vienen por caja,
52 de arroz que no vienen por unidad (por ejemplo "Bolsa" o "0.55 Metros") y
13 de botiquines con unidades como "0.55 Metros".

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
   `[q1 − 1,5·(q3 − q1), q3 + 1,5·(q3 − q1)]`, con división entera. La columna
   `Crudo` de la tabla muestra lo que había antes, por ejemplo un kit de aseo
   a 2180 pesos o un botiquín tipo A a 2000000.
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
`alertaDePrecio` lo convierte en la `Alerta` que devuelve un handler. Ejemplo
real con la banda de kit de aseo:

> Sobrecosto: $80.000 por unidad de kit de aseo personal (hombre o mujer) es
> 2,25 veces la mediana de $35.541 (p75 $37.354; 624 compras de «TVEC -
> Compras por item» entre 2023-02-10 y 2026-11-27, datos.gov.co 3hdv-smhz).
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
- Algunas bandas mezclan presentaciones: en la cobija de 300 g el p25 (19151)
  está lejos de la mediana (33773), señal de dos grupos de precios, y el kit de
  aseo junta versiones de hombre y de mujer de distintos tamaños.
- `normalizarItem` reconoce solo los siete ítems del catálogo. Todo lo demás
  queda sin referencia, que es lo correcto: un precio sin comparación honesta
  no se juzga.
