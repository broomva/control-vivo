# Departamentos de Colombia

Geometría de [Natural Earth, Admin 1, escala 1:10m](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/), versión 5.1.1. [Dominio público](https://www.naturalearthdata.com/about/terms-of-use/).

Se seleccionaron las unidades con nombre de Colombia (adm0_a3 COL), se simplificaron en conjunto con coverage_simplify de Shapely (tolerancia de 0,024 grados) y se guardaron los anillos como trazados SVG. Proyección equirectangular, x = (longitud + 82) × 30, y = (14 − latitud) × 30. Uso ilustrativo.

## Cabeceras municipales

El archivo municipios.json se deriva de [DIVIPOLA, códigos municipios](https://www.datos.gov.co/d/gdxc-w37w) del Departamento Administrativo Nacional de Estadística (DANE). Conserva solo el código y las coordenadas de longitud y latitud, con coma decimal convertida a punto. Esta adaptación de las coordenadas se distribuye bajo la misma [licencia CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
