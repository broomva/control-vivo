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
Necesita la migración `040_precios_referencia.sql` en el esquema de destino
(`bun run db:precios:migrar` aplica solo las 04x).

## Fuente

| Conjunto | Id | Uso |
|---|---|---|
| TVEC - Compras por item | `3hdv-smhz` | Una fila por ítem de orden de compra de la Tienda Virtual del Estado Colombiano: descripción del ítem, `price` (precio unitario), `qty`, `unidad_de_medida`, fecha, orden. 1 518 009 filas, fechas de 2013-10-17 a 2026-12-01, vistas el 2026-12-12. |
| Tienda Virtual del Estado Colombiano - Consolidado | `rgxm-mmea` | Una fila por orden (169 444 filas). Solo se usa para completar entidad y departamento de cada orden. |

Es un precio unitario de verdad (precio por ítem de una orden), no un total
de contrato. Por eso no hizo falta caer a la comparación por familia UNSPSC
de los contratos de SECOP II.

Solo se cargan compras desde el **2023-01-01**. No se ajusta por inflación:
cada banda dice las fechas que cubre.

Los nombres de proveedores no se descargan. La entidad compradora y el
departamento quedan solo en ClickHouse; a PostgreSQL y al repositorio solo
llegan las bandas.

## Ítems

El catálogo está en `packages/kernel/src/precios/catalogo.ts`: para cada ítem,
un filtro SoQL sobre la descripción, las unidades de la fuente que forman
banda y las palabras con que `normalizarItem` lo reconoce en el concepto de
una asignación.

Resultado de la corrida del 2026-12-12 (`bun run db:precios`), en pesos:

| Ítem | Rubro semilla | Unidad | n | Descartadas | p25 | Mediana | p75 | Fechas |
|---|---|---|---|---|---|---|---|---|
| agua potable en botella PET de 600 ml, sin gas | AGUA | caja | 224 | 0 | 21 440 | 23 040 | 25 600 | 2023-01-04 a 2026-11-09 |
| arroz blanco en bolsa de 500 g | ALIMENTACION | unidad | 164 | 28 | 1 851 | 2 129 | 2 277 | 2023-01-10 a 2026-11-05 |
| colchoneta de 80 a 90 × 190 cm | AYUDA_NO_ALIMENTARIA | unidad | 346 | 8 | 203 277 | 251 176 | 286 900 | 2023-01-13 a 2026-12-01 |
| cobija de 300 g | AYUDA_NO_ALIMENTARIA | unidad | 118 | 1 | 19 151 | 33 773 | 40 190 | 2023-01-13 a 2026-08-26 |
| kit de aseo personal (hombre o mujer) | AYUDA_NO_ALIMENTARIA | unidad | 624 | 42 | 24 690 | 35 541 | 37 354 | 2023-02-10 a 2026-11-27 |
| botiquín de primeros auxilios tipo A | SALUD | unidad | 98 | 14 | 166 700 | 200 000 | 245 900 | 2023-02-02 a 2026-11-27 |
| botiquín de primeros auxilios tipo B | SALUD | unidad | 95 | 0 | 610 000 | 793 400 | 947 059 | 2023-03-15 a 2026-11-27 |

También se copiaron dos bandas con menos de 30 filas, que nunca juzgan un
precio (`sin_referencia`): agua 600 ml por `unidad` (n = 20) y arroz 500 g
por `bolsa` (n = 4).

### Descartados

| Ítem | Por qué |
|---|---|
| Carpas o alojamiento temporal | Las filas mezclan carpas de 2 × 2 m, kioscos de 6 × 6 m y sobrecarpas: precios de 80 mil a 6 millones sin una presentación común con filas suficientes. |
| Horas de maquinaria para escombros | La Tienda Virtual vende la máquina (retroexcavadoras de 295 a 430 millones), no la hora. Buscar "HORA" junto a máquina, volqueta o retroexcavadora no dio ninguna fila de alquiler. |
| Kits o mercados alimentarios | "KIT ALIMENT" da 6 filas y "MERCADO" mezcla juguetes y cajas vacías. Se usa el arroz de 500 g como ítem básico de alimentación. |
| Medicamentos | No se exploraron dentro de los 20 minutos de la búsqueda acotada. Los botiquines tipo A y B cubren primeros auxilios. |
| Filas con unidad no reconocida | Por ejemplo arroz con `unidad_de_medida` "0.55 Metros" (52 filas). Se guardan en ClickHouse, pero no forman banda. |

## Cómo se calcula una banda

En ClickHouse, vista `control_vivo.bandas_precio`, por (ítem, unidad):

1. Se toman las filas con precio mayor que cero y una unidad reconocida.
2. **Regla de atípicos: cercas de Tukey.** Con q1 y q3 de todas las filas se
   descarta lo que cae fuera de `[q1 − 1,5·(q3 − q1), q3 + 1,5·(q3 − q1)]`,
   con división entera. Así salen, por ejemplo, un arroz de 500 g a 67 698
   pesos, un kit de aseo a 2 180 pesos y un botiquín tipo A a 2 000 000.
3. Con lo que queda: n, p25, mediana, p75 y las fechas de la primera y la
   última compra. Los cuantiles son exactos y sin interpolar
   (`quantileExact`): el valor observado en la posición ⌊q·n⌋ de la lista
   ordenada. Con n par, la mediana es el elemento superior del centro.

El precio de la fuente llega como decimal ("74233.399999999994"). Se redondea
a peso entero, la mitad hacia arriba, con aritmética de texto y `bigint`
(`pesosDesdeDecimal`), nunca con flotantes.

La carga se puede repetir: la tabla cruda es `ReplacingMergeTree` por
(conjunto, id de fila de Socrata, ítem) y se lee con `FINAL`. En PostgreSQL,
las bandas de una fuente se reemplazan en una sola transacción.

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
> 2,25 veces la mediana de $35.541 (p75 $37.354; 624 compras de la Tienda
> Virtual del Estado entre 2023-02-10 y 2026-11-27, datos.gov.co 3hdv-smhz).
> Supera 2,00 veces la mediana.

En el kernel (`packages/kernel/src/precios/`):

- `normalizarItem(concepto)` lleva el concepto libre a una clave con una tabla
  explícita de palabras, sin modelos. Lo desconocido o ambiguo devuelve `null`
  (sin referencia).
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
  botellas trae.
- Algunas bandas mezclan presentaciones: la cobija de 300 g tiene un grupo de
  órdenes cerca de 19 mil pesos y otro cerca de 34 a 40 mil, y el kit de aseo
  junta versiones de hombre y de mujer de distintos tamaños.
- `normalizarItem` reconoce solo los siete ítems del catálogo. Todo lo demás
  queda sin referencia, que es lo correcto: un precio sin comparación honesta
  no se juzga.
