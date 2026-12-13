# Precios en emergencia frente a compra normal (2026-12-12)

Aporte del carril de QA (Jc), 13 dic 2026. Sirve para calibrar la banda de precios de `docs/precios-de-referencia.md` cuando hay una emergencia declarada. Las secciones A a C las genera `scripts/qa/precios_emergencia.py` (unos 21 minutos; solo datos abiertos de datos.gov.co); la D es una comparación hecha a mano.

Solo agregados. Sin nombres, documentos ni proveedores. Las filas crudas se procesaron en memoria y en una carpeta temporal que se borró al terminar.

## Fuentes y fecha de cada cifra

Todas las cifras se consultaron el **2026-12-12** en la API pública de datos.gov.co (SoQL). Periodo: compras y contratos con fecha desde el **2023-01-01**. Valores en pesos corrientes, sin ajustar por inflación.

- **TVEC - Compras por ítem** (`3hdv-smhz`): precio unitario por ítem de orden de compra de la Tienda Virtual del Estado Colombiano. Fuente de las secciones A.
- **Tienda Virtual del Estado Colombiano - Consolidado** (`rgxm-mmea`): instrumento de agregación y entidad de cada orden, para separar emergencia de compra normal. Se actualizó hasta octubre de 2026, así que las órdenes más recientes pueden quedar sin instrumento y cuentan como normales.
- **SECOP II - Contratos Electrónicos** (`jbjy-vk9h`): valor total de cada contrato. Fuente de las secciones B y C.
- **SECOP II - Proveedores Registrados** (`qmzu-gj57`): fecha de registro de cada proveedor en SECOP II. Fuente de la sección C.

## Qué cuenta como emergencia

Cualquier situación de emergencia declarada en el país, no solo el sismo:
- **TVEC:** la orden se hizo con un instrumento de emergencia (su agregación dice «emergencia» o «desastre», por ejemplo «APM Riesgo y Emergencias», «Atención a Emergencias» o los de COVID-19), o la compró una entidad de gestión del riesgo (UNGRD, oficinas o fondos de gestión del riesgo, Defensa Civil o Cruz Roja).
- **SECOP II:** el contrato se justificó por urgencia manifiesta, o su objeto o la descripción del proceso mencionan una emergencia o una calamidad: emergencia, calamidad, desastre, damnificados, ayuda humanitaria, ola invernal, fenómeno de La Niña o de El Niño, inundación, sismo, avalancha, deslizamiento, incendio forestal, vendaval o COVID-19. Se descarta el ruido («plan de emergencias», «brigada», «iluminación de emergencia», «servicio de urgencias»).
- Todo lo demás cuenta como **compra normal**. Se buscó por palabras clave, así que es una aproximación.

## A. Precio unitario en la Tienda Virtual (TVEC)

Ítems aceptados: 2342, de 1501 órdenes; 1430 órdenes tienen instrumento y entidad en el consolidado. Cada familia se separa por la unidad de medida que trae la fuente, porque un precio por caja no se compara con uno por unidad. Solo se muestran las unidades con 5 compras o más. Se descartaron 114 filas con la unidad vacía o rota (por ejemplo «0.55 metros»).

| Familia | Unidad | Grupo | Compras | Mínimo | Mediana | P90 | Máximo |
|---|---|---|---|---|---|---|---|
| colchoneta | unidad | emergencia | 0 | — | — | — | — |
| colchoneta | unidad | normal | 693 | 25.000 | 202.215 | 329.465 | 714.964 |
| kit de aseo | unidad | emergencia | 345 | 31.312 | 37.347 | 52.598 | 69.456 |
| kit de aseo | unidad | normal | 388 | 2.180 | 25.990 | 37.930 | 260.015 |
| agua para consumo | caja | emergencia | 0 | — | — | — | — |
| agua para consumo | caja | normal | 342 | 11.011 | 23.040 | 27.200 | 27.200 |
| agua para consumo | unidad | emergencia | 0 | — | — | — | — |
| agua para consumo | unidad | normal | 213 | 168 | 23.529 | 68.640 | 900.000 |
| mercado o kit alimentario | unidad | emergencia | 0 | — | — | — | — |
| mercado o kit alimentario | unidad | normal | 48 | 1.750 | 78.806 | 819.784 | 2.514.827 |
| carpa | unidad | emergencia | 0 | — | — | — | — |
| carpa | unidad | normal | 311 | 2.890 | 3.513.072 | 14.161.000 | 90.740.741 |

Ojo: cada familia mezcla presentaciones (tamaños de carpa, colchonetas de distinta medida, agua en bolsa, botella o garrafón, mercados de distinto contenido). La mediana sirve como orden de magnitud, no como banda para bloquear. La banda que usa el repo (`docs/precios-de-referencia.md`) es más estricta: acepta solo descripciones exactas.

Hallazgo: en la Tienda Virtual casi no quedan compras marcadas como de emergencia; solo los kits de aseo tienen un grupo de emergencia con tamaño útil. Las entidades compran en emergencia sobre todo por contratación directa en SECOP II, no por la Tienda Virtual (en el sismo, el 95,7 % de los contratos fue directo; ver el Atlas).

## B. Valor total de los contratos en SECOP II

SECOP II no publica el precio unitario: este es el **valor total de cada contrato** cuyo objeto menciona el bien (se excluyen acueducto, plazas o estudios de mercado y carpas para eventos, y los contratos de menos de $100.000). Un contrato puede incluir otros bienes y cantidades muy distintas, así que mide el tamaño del contrato, no el precio.

| Familia | Grupo | Contratos | Mínimo | Mediana | P90 | Máximo |
|---|---|---|---|---|---|---|
| colchoneta | emergencia | 26 | 3.783.500 | 60.750.000 | 1.749.991.674 | 7.355.730.500 |
| colchoneta | normal | 304 | 1.359.189 | 49.545.000 | 358.386.756 | 4.025.464.771 |
| kit de aseo | emergencia | 72 | 2.000.000 | 40.293.500 | 593.176.720 | 1.655.994.342 |
| kit de aseo | normal | 309 | 556.800 | 44.791.940 | 334.521.200 | 39.287.868.873 |
| agua para consumo | emergencia | 82 | 2.989.569 | 49.976.500 | 523.219.558 | 2.360.000.000 |
| agua para consumo | normal | 4584 | 390.000 | 21.411.150 | 98.381.800 | 78.431.372.549 |
| mercado o kit alimentario | emergencia | 162 | 1.339.433 | 48.140.700 | 600.000.000 | 1.699.793.366 |
| mercado o kit alimentario | normal | 4487 | 297.703 | 28.050.000 | 73.827.588 | 93.707.902.021 |
| carpa | emergencia | 13 | 2.487.100 | 77.350.000 | 837.928.037 | 1.161.580.531 |
| carpa | normal | 734 | 202.300 | 32.729.852 | 215.997.841 | 40.708.938.792 |

## C. Proveedores atípicos en contratos de emergencia (SECOP II, todo el país)

Dos niveles. **Estricto:** urgencia manifiesta o una calamidad declarada en el objeto (calamidad, desastre, damnificados, ayuda humanitaria, ola invernal, fenómeno de La Niña o de El Niño, inundación, sismo, avalancha, deslizamiento, incendio forestal o vendaval). **Amplio:** lo anterior más cualquier mención de «emergencia» o de COVID-19 (puede meter gasto rutinario de bomberos o de salud).

Son **señales para revisar**, no irregularidades probadas.

| | Estricto | Amplio |
|---|---|---|
| Contratos de emergencia desde 2023-01-01 | 33511 | 45641 |
| Valor (COP) | 8.539.620.728.115 | 11.423.840.851.558 |
| … justificados por urgencia manifiesta | 4129 | 4129 |
| Proveedores distintos | 16576 | 22112 |
| Personas jurídicas en contratos que no son de prestación de servicios (con fecha de registro en SECOP II) | 2735 (2252) | 3927 (3091) |
| … registradas en SECOP II 30 días o menos antes de su primer contrato de emergencia | 219 | 262 |
| … 7 días o menos antes | 129 | 145 |
| Personas naturales (con cédula) en contratos de suministro, compraventa u obra | 442 personas · 625 contratos · $259.704.696.752 | 616 personas · 887 contratos · $286.937.503.721 |
| Proveedores con contratos de emergencia en 3 departamentos o más | 14 | 97 |
| Proveedores con 10 contratos de emergencia o más | 133 | 225 |
| Parte del valor en el 1 % de proveedores más grandes | 61.1 % (165 proveedores) | 61.7 % (221 proveedores) |
| Parte del valor en los 10 proveedores más grandes | 23.2 % | 20.8 % |

Límites: el nivel estricto **sobreestima**, porque «desastre» también aparece en contratos de rutina de las oficinas de «gestión del riesgo de desastres»; la cifra que sí es una emergencia declarada es la de urgencia manifiesta (4.129 contratos). La fecha de registro solo existe para quien está en el conjunto de proveedores registrados. Un mismo proveedor puede aparecer con documentos escritos de forma distinta. No se cruzaron sanciones: el conjunto abierto de multas que se encontró es de SECOP I.

## D. Comparación con las bandas del repo

Bandas del repo: leídas el 2026-12-12 de `control_vivo.bandas_precio` en ClickHouse, con acceso de solo lectura. Las calcula el repo con TVEC `3hdv-smhz`, solo con descripciones exactas, entre 2023 y 2026. Regla del repo: revisión por encima del p75 + 10 % y bloqueo por encima de 2 veces la mediana.

| Ítem | Banda del repo: mediana · p75 | Revisión desde | Bloqueo desde | Lo que muestra este archivo |
|---|---|---|---|---|
| Kit de aseo | 35.541 · 37.347 (617 compras) | 41.083 | 71.083 | En emergencia (345 compras), la mediana es 37.347 y el p90, 52.598. Entre el 10 % y el 50 % de las compras de emergencia caerían en revisión; ninguna se bloquearía (el máximo es 69.456). |
| Colchoneta 190 cm | 255.378 · 284.900 (206 compras) | 313.391 | 510.757 | No hay compras de emergencia en TVEC. En compra normal (todas las medidas), la mediana es 202.215 y el p90, 329.465. |
| Agua, mercados y carpas | sin banda | — | — | El repo no tiene banda: esas compras no se revisan por precio. Son las que más se compran en emergencia (sección B). |

Conclusión para el equipo: la banda del kit de aseo es razonable para bloquear, pero en emergencia mandaría a revisión una parte de las compras legítimas. Una tolerancia mayor en emergencia (por ejemplo, p90 de emergencia) evitaría frenar lo urgente, que es lo que pide el reto. Es una recomendación de QA, no una decisión.

_Secciones A a C generadas por `scripts/qa/precios_emergencia.py` en 1258 s._
