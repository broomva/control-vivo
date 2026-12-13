# Precios en compras de emergencia

## Fuentes y fecha de cada cifra

Las tablas A, B y C muestran los agregados de la ejecución del 13 de diciembre de 2026 del [script de precios](../scripts/qa/precios_emergencia.py). El filtro comienza el 2023-01-01 y no fija fecha final. Los pesos son corrientes. Para repetir la consulta se necesita internet: `python3 -I scripts/qa/precios_emergencia.py salida.md`. Una ejecución tarda entre 15 y 21 minutos. Las fuentes se actualizan y una nueva ejecución puede dar otros resultados. [Registro público de la corrida y de la revisión](https://github.com/broomva/control-vivo/pull/51#issuecomment-7664471910).

- [TVEC - Compras por item](https://www.datos.gov.co/d/3hdv-smhz): precio por ítem.
- [Tienda Virtual del Estado Colombiano - Consolidado](https://www.datos.gov.co/d/rgxm-mmea): instrumento y entidad de cada orden, cuando hay cruce.
- [SECOP II - Contratos Electrónicos](https://www.datos.gov.co/d/jbjy-vk9h): valor total de cada contrato.
- [SECOP II - Proveedores Registrados](https://www.datos.gov.co/d/qmzu-gj57): fecha de registro cuando consta en la fuente.

## Qué cuenta como emergencia

Cualquier emergencia en el país, no solo el sismo, identificada por palabras clave o por la justificación de urgencia manifiesta (no se cruzó con las declaratorias):
- **TVEC:** la orden se hizo con un instrumento de emergencia (su agregación dice «emergencia» o «desastre», por ejemplo «APM Riesgo y Emergencias», «Atención a Emergencias» o los de COVID-19), o la compró una entidad de gestión del riesgo (UNGRD, oficinas o fondos de gestión del riesgo, Defensa Civil o Cruz Roja).
- **SECOP II:** el contrato se justificó por urgencia manifiesta, o su objeto o la descripción del proceso mencionan una emergencia o una calamidad: emergencia, calamidad, desastre, damnificados, ayuda humanitaria, ola invernal, fenómeno de La Niña o de El Niño, inundación, sismo, avalancha, deslizamiento, incendio forestal, vendaval o COVID-19. Se descarta el ruido («plan de emergencias», «brigada», «iluminación de emergencia», «servicio de urgencias»).
- Todo lo demás cuenta como **compra normal**. Se buscó por palabras clave, así que es una aproximación.

## A. Precio unitario en la Tienda Virtual (TVEC)

En las tablas, `s/d` significa «sin datos».

Ítems aceptados: 2342, de 1501 órdenes; 1430 órdenes tienen instrumento y entidad en el consolidado. Cada familia se separa por la unidad de medida que trae la fuente, porque un precio por caja no se compara con uno por unidad. Solo se muestran las unidades con 5 compras o más. Se descartaron 114 filas con la unidad vacía o rota.

| Familia | Unidad | Grupo | Compras | Mínimo | Mediana | P90 | Máximo |
|---|---|---|---|---|---|---|---|
| colchoneta | unidad | emergencia | 0 | s/d | s/d | s/d | s/d |
| colchoneta | unidad | normal | 693 | 25.000 | 202.215 | 329.465 | 714.964 |
| kit de aseo | unidad | emergencia | 345 | 31.312 | 37.347 | 52.598 | 69.456 |
| kit de aseo | unidad | normal | 388 | 2.180 | 25.990 | 37.930 | 260.015 |
| agua para consumo | caja | emergencia | 0 | s/d | s/d | s/d | s/d |
| agua para consumo | caja | normal | 342 | 11.011 | 23.040 | 27.200 | 27.200 |
| agua para consumo | unidad | emergencia | 0 | s/d | s/d | s/d | s/d |
| agua para consumo | unidad | normal | 213 | 168 | 23.529 | 68.640 | 900.000 |
| mercado o kit alimentario | unidad | emergencia | 0 | s/d | s/d | s/d | s/d |
| mercado o kit alimentario | unidad | normal | 48 | 1.750 | 78.806 | 819.784 | 2.514.827 |
| carpa | unidad | emergencia | 0 | s/d | s/d | s/d | s/d |
| carpa | unidad | normal | 311 | 2.890 | 3.513.072 | 14.161.000 | 90.740.741 |

Ojo: cada familia mezcla presentaciones (tamaños de carpa, colchonetas de distinta medida, agua en bolsa, botella o garrafón, mercados de distinto contenido). La mediana sirve como orden de magnitud, no como banda para bloquear. La banda que usa el repo (`docs/precios-de-referencia.md`) es más estricta: acepta solo descripciones exactas.

En las familias y unidades que aparecen en la tabla, solo el kit de aseo tiene compras que cumplen el filtro de emergencia.

## B. Valor total de los contratos en SECOP II

La sección B toma de esta fuente el **valor total de cada contrato** cuyo objeto menciona el bien (se excluyen acueducto, plazas o estudios de mercado y carpas para eventos, y los contratos de menos de $100.000). Un contrato puede incluir otros bienes y cantidades muy distintas, así que mide el tamaño del contrato, no el precio.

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

Dos niveles. **Estricto:** contratos justificados por urgencia manifiesta (es la justificación de la modalidad, no una declaratoria de desastre) o cuyo objeto o descripción mencionan una calamidad (calamidad, desastre, damnificados, ayuda humanitaria, ola invernal, fenómeno de La Niña o de El Niño, inundación, sismo, avalancha, deslizamiento, incendio forestal o vendaval). **Amplio:** lo anterior más cualquier mención de «emergencia» o de COVID-19 (puede meter gasto rutinario de bomberos o de salud). Las consultas no tienen fecha final ni insumo congelado: otra corrida puede dar otras cifras.

Son **señales para revisar**, no irregularidades probadas.

| | Estricto | Amplio |
|---|---|---|
| Contratos de emergencia desde 2023-01-01 | 34.106 | 46.384 |
| Valor (COP) | 8.674.397.659.724 | 11.654.774.485.632 |
| … justificados por urgencia manifiesta | 4129 | 4129 |
| Proveedores distintos | 16.931 | 22.524 |
| Proveedores registrados con NIT en contratos que no son de prestación de servicios (entre paréntesis, cuántos de esos proveedores tienen fecha de registro en SECOP II). El NIT no prueba persona jurídica | 2849 (2331) | 4052 (3181) |
| … registrados en SECOP II 30 días o menos antes de su primer contrato que cumple el filtro en esta muestra | 225 | 271 |
| … 7 días o menos antes | 131 | 150 |
| Personas naturales (con cédula) en contratos de suministro, compraventa u obra | 455 personas · 640 contratos · $261.834.058.388 | 630 personas · 906 contratos · $290.644.441.317 |
| Proveedores con contratos de emergencia en 3 departamentos o más | 19 | 100 |
| Proveedores con 10 contratos de emergencia o más | 137 | 229 |
| Parte del valor en el 1 % de proveedores más grandes | 60,7 % (169 proveedores) | 61,6 % (225 proveedores) |
| Parte del valor en los 10 proveedores más grandes | 22,9 % | 20,4 % |

Límites: la fecha de registro solo existe para quien está en el conjunto de proveedores registrados. Un mismo proveedor puede aparecer con documentos escritos de forma distinta. No se cruzaron sanciones: el conjunto abierto de multas que se encontró es de SECOP I.

## Cómo usar la comparación

La tabla A compara líneas de compra por unidad y familia. La tabla B compara contratos completos. Ninguna permite concluir por sí sola que una compra tuvo sobrecosto. Para revisar una asignación, Control Vivo exige una descripción comparable a la del artículo de referencia. Las bandas y la regla aplicada se explican en [Precios de referencia](precios-de-referencia.md).

En el corte revisado, las 345 líneas de kits de aseo clasificadas como compras de emergencia correspondían a 19 órdenes. Al aplicar la regla de descripción exacta, quedaron 343 líneas comparables: 43 superaron el umbral de revisión y ninguna superó el de bloqueo. La revisión sin contexto previo hizo este cruce en el commit `3d366bd`, antes del cambio posterior en el filtro de contratos de emergencia. El resultado describe solo esas órdenes. [Cálculo publicado por la revisión sin contexto previo](https://github.com/broomva/control-vivo/pull/51#issuecomment-7664213788).
