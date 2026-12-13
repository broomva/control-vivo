# Departamentos de Colombia

Geometría de [Natural Earth, Admin 1, escala 1:10m](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/), versión 5.1.1. [Dominio público](https://www.naturalearthdata.com/about/terms-of-use/).

Se seleccionaron las unidades con nombre de Colombia (adm0_a3 COL), se simplificaron en conjunto con coverage_simplify de Shapely (tolerancia de 0,024 grados) y se guardaron los anillos como trazados SVG. Proyección equirectangular, x = (longitud + 82) × 30, y = (14 − latitud) × 30. Uso ilustrativo.

## Cabeceras municipales

El archivo municipios.json se deriva de [DIVIPOLA, códigos municipios](https://www.datos.gov.co/d/gdxc-w37w) del Departamento Administrativo Nacional de Estadística (DANE). Conserva solo el código y las coordenadas de longitud y latitud, con coma decimal convertida a punto. Esta adaptación de las coordenadas se distribuye bajo la misma [licencia CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Globo

`tierra.bin` conserva la silueta de tierra firme de Natural Earth usada en el video de Control Vivo. Es una máscara de 30 000 muestras de la esfera de Fibonacci, sin datos de contratos. Para cada índice `i` desde cero se marca el bit `i % 8` del byte `floor(i / 8)` si algún polígono terrestre de la escena contiene el punto de longitud `(i × 137.507764) % 360 − 180` grados y latitud `asin(2 × (i + 0.5) / 30000 − 1)` radianes. El navegador reconstruye solo los puntos marcados. Los límites departamentales y las cabeceras se proyectan sobre la misma esfera.
