# Fuentes de datos del sismo (10 de agosto de 2026)

Este documento describe el mapa de fuentes que alimenta la instantánea
reproducible de **Control Vivo** (`public/datos/sismo/`), generada por
`bun run datos:sismo` (`scripts/datos/sismo.ts`) con datos abiertos de
`datos.gov.co` (Socrata SoQL) y la API de [Croma](https://usecroma.com/openapi.json)
con la credencial del equipo en el entorno.

El reto corresponde a la emergencia declarada por el **Decreto 1261 del 19 de
agosto de 2026** tras el sismo del **10 de agosto de 2026**. Como señala la
página del reto, los contratos del sismo no comparten un identificador único en
SECOP; por eso la instantánea usa un filtro textual conservador y auditable
(`meta.json -> filtro`) y separa los universos no equivalentes.

## Criterio del núcleo y separación de cifras

### 1. Cifras calculadas por el script (`bun run datos:sismo` · `meta.json`)

El 12 de diciembre de 2026 la selección combinada reunió **1.288 contratos**
por **267.212.083.400 COP**. Son candidatos textuales desde el 10 de agosto,
no una certificación de que cada gasto corresponda al sismo.

| Plataforma | Fuente de la instantánea | Contratos | Valor contratado en COP |
|---|---|---:|---:|
| SECOP I | Croma | 309 | 29.233.225.843 |
| SECOP II | datos.gov.co | 979 | 237.978.857.557 |

SECOP II conserva la consulta de `jbjy-vk9h`. Busca las subcadenas
`SISMO` y `TERREMOTO` en el objeto y la descripción del proceso. Puede
captar coincidencias como `VIRTUOSISMO`. El grupo de urgencia manifiesta
fuera del filtro textual se sigue contando aparte en la consola.

Para SECOP I se consulta `POST /co/secop/contracts-search/v1` con
`platform=secop_i`, `query=sismo` y `query=terremoto` por separado.
Se filtra por fecha de firma desde el sismo hasta el día del corte de SECOP II,
ambos inclusive. Se verifican las filas y la paginación de 100 en 100. Si
`total_is_exact` es falso, se divide el intervalo en dos sin repetir días.
Se conserva una fila por `id` y se rechazan versiones contradictorias.
La corrida se detiene antes de exceder 80 llamadas. Las pruebas usan datos
inventados y no consumen créditos.

Como comparación, Croma busca en el objeto y las partes del contrato.
En el mismo intervalo, la unión de las dos palabras en Croma dio 309
contratos de SECOP I y 947 de SECOP II, **1.256 entre ambas plataformas**.
Los dos métodos comparten 930 IDs de SECOP II. Otros 49 aparecen solo en
Socrata y 17 solo en Croma. Las filas de SECOP II de Croma se usan únicamente
para esa comparación. `meta.advertencias` explica los métodos y
`meta.comparacionCroma` publica los conteos por consulta, los ID en común
y el total de la unión por plataforma.

### Contrato de datos para el Atlas

- `plataforma` vale `secop_i` o `secop_ii`. Los ID de SECOP I conservan el
  prefijo de Croma y los de SECOP II conservan su ID original. Si
  `entidad.nitDisponible` es falso, `entidad.nit` está vacío. La reproducción
  distingue esas entidades por nombre con un marcador interno de NIT ausente.
- `valorCop` y los conteos de contratos abarcan ambas plataformas. El valor
  de SECOP I proviene de `value`. La selección no trae UNSPSC ni desglose de
  financiación para SECOP I. Ese valor pasa a `fuente:sin_desagregar`.
- Cuando `facturacionDisponible` o `pagoDisponible` es falso, mostrar **Sin
  información**. El texto numérico de ese campo solo conserva la compatibilidad
  de las sumas. En el flujo, `estado:sin_informacion` separa el importe sin
  datos de ejecución de un importe efectivamente informado como sin facturar.
- `facturadoCop` y `pagadoCop` suman únicamente registros informados.
  `meta.totales` y cada semana incluyen `contratosConFacturacionReportada` y
  `contratosConPagoReportado`. Cada municipio y proveedor incluye este último
  conteo para su total pagado. Si la cobertura es cero, mostrar **Sin información**.
  Para una proporción, usar solo el valor de contratos cubiertos por ese indicador.
  En esta extracción ambas medidas cubren los 979 contratos de SECOP II.

### 2. Observaciones manuales y referencias externas (fuera de `meta.json`)

- **UNGRD Emergencias V2 (`2343-nuqp`):** verificado directamente en Socrata
  como conjunto de brecha (6 506 filas, fechas `2025-01-01` a `2025-12-31`); no
  contiene el sismo de 2026 y no ingresa a `meta.json`.
- **Fondo Milagro en SECOP II:** observado manualmente en `jbjy-vk9h` que el
  fideicomiso sí aparece, pero únicamente con filas de valor cero (su
  constitución por el Ministerio de Hacienda el **5 de octubre de 2026** y un
  convenio con Fonvivienda el **25 de noviembre de 2026**); la ejecución
  contractual y los giros derivados bajo derecho privado no figuran en SECOP II.
- **Referencia independiente del universo:** los informes de **Transparencia
  por Colombia** bajo la iniciativa *Transparencia Reconstruye*
  (<https://transparenciacolombia.org.co/>) sirven como referencia externa
  sobre el seguimiento ciudadano al universo contractual de la emergencia; sus
  cifras no se copian aquí sin enlace directo al reporte correspondiente.

## Mapa de fuentes (abiertas y cerradas)

Las seis piezas del reto son: **(1) Actores registrados**, **(2) Rubros con
topes**, **(3) Proveedores validados**, **(4) Asignación con cupo**, **(5)
Factura y recibido** y **(6) Balance permanente**.

| Fuente | Publicador | Id y URL | Qué aporta a Control Vivo | Piezas del reto | Llave de cruce | Última actualización | Límites conocidos y estado |
|---|---|---|---|---|---|---|---|
| SECOP I · Contratos | Colombia Compra Eficiente vía Croma | [contracts-search](https://api.croma.run/co/secop/contracts-search/v1) | Candidatos por texto y fecha de firma | (1), (4), (6) | ID de contrato, NIT jurídico, DIVIPOLA | `2026-12-12` | Sin pagos ni facturación reportados en este corte. |
| SECOP II · Contratos Electrónicos | Agencia Nacional de Contratación Pública - Colombia Compra Eficiente | `jbjy-vk9h` · <https://www.datos.gov.co/resource/jbjy-vk9h.json> | Candidatos textuales de SECOP II (979 filas, verificado contra `count(*)` y `id_contrato` únicos): entidad, valor, facturado, pagado, 6 fuentes de recursos, modalidad, UNSPSC y estado | (1), (2), (4), (5), (6) | `id_contrato`, `nit_entidad`, `documento_proveedor` | `2026-12-12` | Sin identificador común de emergencia (contiene falsos positivos textuales como `VIRTUOSISMO`); 43 filas traen `ciudad` o `departamento = "No Definido"` y se resuelven a DIVIPOLA por sede/nombre de la entidad; 13 contratos tienen valor cero, 3 positivos no desagregan fuentes (COP 21.000.000) y 1 tiene desagregación parcial (COP 183.333), para 4 contratos y COP 21.183.333 en `sin_desagregar`. |
| SECOP II · Proveedores Registrados | Colombia Compra Eficiente | `qmzu-gj57` · <https://www.datos.gov.co/resource/qmzu-gj57.json> | Fecha de inscripción del proveedor en SECOP II (`fecha_creacion`) y categoría principal (conteo en `meta.fuentes`) | (3) | NIT canónico base 9 con verificación de DV DIAN (el respaldo por `codigo_proveedor` rechaza cualquier fila cuyo NIT contradiga la base 9) | `2026-12-12` | La fecha se compara con el sismo del `2026-08-10` (`REGISTRO_SECOP_POSTERIOR`). |
| RUES abierto · Personas Naturales, Jurídicas y ESAL | Confecámaras | `c82u-588k` · <https://www.datos.gov.co/resource/c82u-588k.json> | Fecha de matrícula (`fecha_matricula`), CIIU principal (`cod_ciiu_act_econ_pri`), `estado_matricula`, `ultimo_ano_renovado`, `organizacion_juridica`, `codigo_camara` y `matricula` (conteo en `meta.fuentes`) | (3) | NIT canónico base 9 con verificación de `digito_verificacion` | `2026-12-11` | Corte abierto con rezago; algunos NIT societarios no aparecen (`SIN_REGISTRO_ABIERTO`, no es prueba de irregularidad: incluye entidades públicas y esquemas asociativos). Con múltiples filas `ACTIVA` se elige determinísticamente por último año renovado, fecha de matrícula y `(codigo_camara, matricula)`; la fecha más antigua evita falsos positivos por traslado de cámara y `EMPRESA_RECIENTE` exige matrícula anterior o igual a la primera firma. |
| SECOP II · Rubros Presupuestales | Colombia Compra Eficiente | `cwhv-7fnp` · <https://www.datos.gov.co/resource/cwhv-7fnp.json> | Desagregación por rubro presupuestal (`codigo`, `nombre`, `valor_actual`) por contrato | (2), (4), (6) | `id_contrato` | `2026-11-27` | **Brecha real:** su histórico abierto solo contiene registros hasta `anno = 2022` (0 cruces para contratos de 2026). Por eso el flujo usa las 6 columnas de financiación de `jbjy-vk9h`. |
| SECOP II · Adiciones | Colombia Compra Eficiente | `cb9c-h8sn` · <https://www.datos.gov.co/resource/cb9c-h8sn.json> | Conteo y traza de adiciones y modificaciones a contratos del núcleo (287 filas cruzadas) | (4), (6) | `id_contrato` | `2026-12-11` | Registra modificaciones de plazo, valor o condiciones sin separar siempre el monto en columna numérica propia. |
| Multas y Sanciones SECOP I | Colombia Compra Eficiente | `4n4q-k399` · <https://www.datos.gov.co/resource/4n4q-k399.json> | Sanciones en firme por contratista (`SANCION_PREVIA`) | (3) | `documento_contratista` canonicalizado a base 9 (variantes base 9, 10 dígitos con DV válido y `NIT-DV`) | `2026-11-25` | Solo cubre SECOP I histórico (conteo por proveedores del corte combinado en `meta.fuentes`). No reemplaza antecedentes de Procuraduría ni Contraloría. |
| DANE · DIVIPOLA códigos municipios | DANE | `gdxc-w37w` · <https://www.datos.gov.co/resource/gdxc-w37w.json> | Catálogo oficial de 1 122 municipios y áreas no municipalizadas (`packages/ontology/src/datos/divipola.json`) | (1), (4), (6) | `cod_mpio` (5 dígitos) y `(dpto, nom_mpio)` normalizado | `2025-01-24` | Los nombres en SECOP II usan variantes (`Bogotá`, `Cali`, `Santafé De Antioquia`, `Piendamó`) que se normalizan contra DIVIPOLA. |
| MinTIC · Resultados encuesta entidades Terremoto | Ministerio TIC | `v3tn-7h59` · <https://www.datos.gov.co/resource/v3tn-7h59.json> | Conteo agregado de respuestas de entidades públicas afectadas (409 respuestas) | (1), (6) | Solo `count(*)` agregado | `2026-09-08` | Contiene columnas de correo y nombre de quien respondió; **nunca** se seleccionan ni almacenan. Solo sirve como referencia agregada de afectación institucional. |
| UNGRD · Emergencias V2 | UNGRD | `2343-nuqp` · <https://www.datos.gov.co/resource/2343-nuqp.json> | Registro histórico de emergencias y daños municipales | (1), (2) | `codificaci_n_segun_divipola` | `2026-11-06` | **Brecha observada manualmente:** solo contiene eventos de `2025` (6 506 filas, `2025-01-01` a `2025-12-31`). El sismo del 10 de agosto de 2026 no está cargado; no se usa en la instantánea. |
| TVEC · Compras por ítem y Consolidado | Colombia Compra Eficiente | `3hdv-smhz` y `rgxm-mmea` · <https://www.datos.gov.co/resource/3hdv-smhz.json> | Bandas de precios unitarios de referencia (p25, mediana, p75) para bloquear sobrecostos (ver `docs/precios-de-referencia.md`) | (4), (5) | Descripción curada y unidad de medida | `2026-12-01` | Refleja precios de Tienda Virtual (acuerdos marco/grandes superficies), no necesariamente logística directa en emergencia. |
| DIAN · Factura electrónica por CUFE (no abierta) | DIAN (vía Croma API) | Endpoint `co/dian/electronic-document` (Croma API) | Verificación en vivo de existencia, emisor y valor de factura electrónica por CUFE | (5), (6) | `cufe` (96 hex) | En vivo (consulta bajo demanda) | **No abierta; integración pendiente de llave.** En el kernel actual el formato del CUFE y la verificación DIAN corren en modo simulado y están etiquetados como simulados en la interfaz. |
| RUES en vivo (no abierto) | Confecámaras (vía Croma API) | Endpoint `co/rues/entity-by-nit` (Croma API) | Estado mercantil, renovación y actividad económica en tiempo real por NIT | (3) | `nit` | En vivo (consulta bajo demanda) | **No abierta; integración pendiente de llave.** Mientras se activa, la instantánea usa el corte abierto `c82u-588k` y el kernel marca la verificación en vivo como simulada. |
| Antecedentes Procuraduría y Contraloría (no abiertos) | Procuraduría / Contraloría (vía Croma API) | Endpoints de antecedentes en Croma API | Inhabilidades disciplinarias y responsabilidad fiscal vigentes | (3) | `nit` / documento | En vivo (consulta bajo demanda) | **No abiertos; integración pendiente de llave.** El corte abierto solo cubre multas SECOP I (`4n4q-k399`), lo cual se declara explícitamente. |
| SIIF Nación (no abierto) | Ministerio de Hacienda y Crédito Público | Sin endpoint público abierto | Ejecución presupuestal de caja (CDP, RP, obligación y orden de pago del PGN) | (2), (5), (6) | Código de rubro / RP / contrato | No disponible en abierto | **No abierto.** Control Vivo no puede leer pagos de tesorería en vivo desde SIIF; depende de `valor_facturado` y `valor_pagado` reportados en SECOP II y de los recibidos registrados en el propio kernel. |
| Fondo Milagro (fideicomiso de derecho privado) | Fideicomiso privado / gestión de reconstrucción | Solo registros de valor cero en `jbjy-vk9h`; sin detalle contractual abierto | Constitución del fideicomiso y convenios marco; los contratos y giros ejecutados por el patrimonio autónomo no son públicos en SECOP | (1), (2), (4), (6) | `id_contrato` (solo registros de valor cero) | Observado manualmente en `jbjy-vk9h` | **Punto ciego real que el producto busca cerrar:** SECOP II muestra únicamente filas de valor cero para el fideicomiso (constitución por el Ministerio de Hacienda el 5 de octubre de 2026 y convenio con Fonvivienda el 25 de noviembre de 2026); su contratación y giros posteriores bajo derecho privado no se publican en SECOP II. |

## Inventario ampliado del corte SECOP II

Sondeo del 12 de diciembre de 2026 sobre los 979 contratos de SECOP II de la
instantánea. El [catálogo de Socrata](https://api.us.socrata.com/api/catalog/v1?domains=www.datos.gov.co&q=SECOP)
permitió identificar las tablas. Se contrastó cada cruce con la fuente sin
filtro o con otro conjunto de claves. Una fila puede representar un evento,
una versión o una partida. Los conteos de las distintas fuentes se superponen.
Las cifras del inventario son mediciones únicas del 12 de diciembre de 2026.
Cada sondeo sin integración (modificaciones a procesos, SIRI, responsabilidad
fiscal, SIC, compromisos, rubros sin cruce, SGR, contratos de proyectos,
emergencias y Fondo Milagro) se midió una vez el 12 de diciembre de 2026,
sin script de reproducción del sondeo. Los archivos integrados se regeneran
con los comandos de esta sección.

| Fuente y aporte | Acceso | Llave | Estado y conteo medido |
|---|---|---|---|
| [Contratos electrónicos](https://www.datos.gov.co/d/jbjy-vk9h) · valor y plazo | Abierto | ID contrato | Integrada. 979 contratos, 74 con días adicionales positivos. |
| [Proveedores](https://www.datos.gov.co/d/qmzu-gj57) y [RUES](https://www.datos.gov.co/d/c82u-588k) · registro | Abierto | NIT y código SECOP | Integradas. 182 y 171 filas de entrada respectivamente según `meta.json`. El corte conserva 176 proveedores jurídicos. |
| [DIVIPOLA](https://www.datos.gov.co/d/gdxc-w37w) · territorio | Abierto | Código municipal | Integrada. 1.122 códigos, 74 en el corte. |
| [Adiciones](https://www.datos.gov.co/d/cb9c-h8sn) · clase y fecha | Abierto | ID contrato y modificación | Integrada. 287 eventos de 206 contratos entre 8.670.953 filas. 10 adiciones en valor en 9 contratos. |
| [Modificaciones](https://www.datos.gov.co/d/u8cx-r425) · valor registrado, estado y días | Abierto | ID contrato y modificación | Integrada. 137 de 8.422.500 filas, 94 contratos. 121 filas publicadas en 85 contratos. |
| [Suspensiones](https://www.datos.gov.co/d/u99c-7mfm) · fechas | Abierto | ID contrato | Integrada. 13 filas de un contrato. |
| [Procesos](https://www.datos.gov.co/d/p6dx-8zbt) · modalidad, invitaciones y respuestas | Abierto | Portafolio, aviso e ID proceso | Integrada. Por ID de contrato solo 25 cruces. Por portafolio, 971 filas candidatas y 968 procesos para 979 contratos. |
| [Ofertas 2025 y 2026](https://www.datos.gov.co/d/wi7w-2nvm) · ofertas recibidas | Abierto | ID portafolio | Integrada. 434 filas, 52 ofertas distintas en 31 portafolios. Con ID de proceso el cruce da 0. |
| [Proponentes](https://www.datos.gov.co/d/hgi6-6wh3) · participación | Abierto | ID procedimiento | Integrada. 52 filas de 31 procesos entre 2.408.325 filas. Sin datos de postores. |
| [Modificaciones a procesos](https://www.datos.gov.co/d/e2u2-swiw) · historial | Abierto | ID proceso | Sondeada, sin cruce temporal. 24.744 filas en una fuente actualizada por última vez en 2021. |
| [Multas y sanciones I](https://www.datos.gov.co/d/4n4q-k399) · registros históricos | Abierto | NIT por rol | Integrada. De 1.718 filas, 0 por proveedor jurídico, 99 por entidad emisora (11 NIT) y 9 con la entidad como contratista (4 NIT). |
| [Multas y sanciones II](https://www.datos.gov.co/d/it5q-hg94) · registro de plataforma | Abierto | ID contrato y códigos SECOP de entidad y proveedor | Integrada. 0 por contrato o proveedor. De 590 filas, 15 de 8 entidades creadoras, todas de tipo «Comentarios positivos». No se cuentan como sanciones. |
| [SIRI](https://www.datos.gov.co/d/iaeu-rcn6) y [Responsabilidad fiscal](https://www.datos.gov.co/d/jr8e-e8tu) | Abierto | NIT jurídico | Sondeadas, vacías para estos NIT. 0 cruces sobre 41.847 y 60 filas respectivamente. La segunda es una fuente parcial de 2022. |
| [Sanciones SIC](https://www.datos.gov.co/d/73dx-n59j) | Abierto | Sin NIT | Sondeada, sin cruce. 0 llaves de identificación fiscal, solo texto libre. |
| [Facturas](https://www.datos.gov.co/d/ibyt-yi2f) · valores y confirmación | Abierto | ID contrato | Integrada. 813 de 23.841.759 filas en 529 contratos. 232 filas con pago confirmado en 160 contratos. |
| [Plan de pagos](https://www.datos.gov.co/d/uymx-8p3j) · fecha real de pago | Abierto | ID contrato | Integrada. 590 filas en 354 contratos, 186 con fecha real. |
| [Garantías](https://www.datos.gov.co/d/gjp9-cutm) y [ejecución](https://www.datos.gov.co/d/mfmm-jqmq) · coberturas y entregas | Abierto | ID contrato | Integradas. 72 filas en 21 contratos y 33 en 22 respectivamente. |
| [Solicitudes CDP](https://www.datos.gov.co/d/a86w-fh92) · respaldo presupuestal | Abierto | ID contrato | Integrada. 953 filas de 917 contratos. |
| [Compromisos](https://www.datos.gov.co/d/skc9-met7) y [rubros](https://www.datos.gov.co/d/cwhv-7fnp) | Abierto | ID contrato | Sondeadas, vacías. 0 cruces en cada tabla. |
| [BPIN por proceso](https://www.datos.gov.co/d/d9na-abhe) · vínculo de inversión | Abierto | `id_contracto` y BPIN | Integrada. 537 filas validadas en 477 contratos, 127 BPIN distintos. |
| DNP · [proyectos](https://www.datos.gov.co/d/cf9k-55fw) y [ejecución financiera](https://www.datos.gov.co/d/v4ap-cvae) | Abierto | BPIN | Integradas. 127 proyectos y 810 filas financieras para los mismos 127 códigos. |
| DNP · [proyectos SGR](https://www.datos.gov.co/d/mzgh-shtp) | Abierto | BPIN | Sondeada, vacía. 0 cruces de 127 BPIN contra 35.010 filas. |
| DNP · [contratos de proyectos](https://www.datos.gov.co/d/uwns-mbwd) | Abierto | BPIN | Sondeada, sin cruce unívoco a contrato. 50.109 filas para 9 BPIN, incluyen otros contratos. |
| [Emergencias UNGRD V2](https://www.datos.gov.co/d/2343-nuqp) | Abierto | Fecha y DIVIPOLA | Sondeada, vacía. 0 desde el sismo, las 6.506 filas corresponden a 2025. |
| [Encuesta MinTIC](https://www.datos.gov.co/d/v3tn-7h59) · afectación institucional | Abierto | Municipio declarado | Integrada como conteo de 409 respuestas. Sin DIVIPOLA explícito para un cruce seguro. |
| [Fondo Milagro](https://api.us.socrata.com/api/catalog/v1?domains=www.datos.gov.co&q=Fondo%20Milagro) | Catálogo abierto | Sin llave | No disponible. El único resultado fue ajeno al fondo. 0 tablas de contratos identificadas. |

### Archivos complementarios

`bun run scripts/datos/adiciones.ts` genera [adiciones.json](../public/datos/sismo/adiciones.json).
Se conserva cada evento con su clase y fecha y se enlaza la versión por
identificador de modificación y contrato. El plazo acumulado proviene de
`dias_adicionados`. El valor en la versión coincide a menudo con el total
contratado. No se suma como incremento. `valorAdicionadoCop` queda nulo
cuando la fuente no identifica el aumento en pesos.

Los siguientes comandos consultan exclusivamente las columnas indicadas en
cada script y generan archivos independientes en `public/datos/sismo/`.
Las fuentes son dinámicas. `fuente.extraidoEn` registra la hora de extracción de cada archivo en UTC. `corteDatos` identifica la selección de contratos
y cada enlace permite consultar la tabla de origen.

| Comando | Resultado y alcance |
|---|---|
| `bun run scripts/datos/competencia.ts` | `competencia.json` agrupa por proceso. Dentro del portafolio se busca contrato, luego aviso y finalmente candidato único. Se deduplican ofertas por identificador. En dos portafolios con varios procesos se dejan sin asignar tres ofertas. Las otras 49 se asocian al proceso. Las invitaciones y las filas de proponentes se cuentan aparte. |
| `bun run scripts/datos/sanciones.ts` | `sanciones.json` distingue emisor y contratista. Se consultan 176 proveedores jurídicos y 109 NIT de entidad normalizados (111 grafías). En SECOP II, 27 entidades tienen código de proveedor en el registro. Los comentarios positivos se conservan por tipo y estado, sin texto. Los cruces históricos no acreditan sanción vigente ni se atribuyen al sismo. |
| `bun run scripts/datos/ejecucion.ts` | `facturas.json`, `pagos.json`, `garantias.json`, `entregas.json`, `cdp.json` y `suspensiones.json` conservan filas solo de personas jurídicas. Las facturas, el plan de pagos y el contrato pueden representar la misma obligación en etapas distintas y no se suman entre sí. |
| `bun run scripts/datos/inversion.ts` | `inversion.json` enlaza contratos y fichas DNP por BPIN validado. Las cifras financieras corresponden al proyecto entero, no se suman al gasto del sismo. |

En los seis archivos de ejecución, `total` cuenta todas las filas y contratos.
`registros` y `contratosConRegistro` cubren solo el detalle de personas
jurídicas. `personasNaturales` conserva por fuente únicamente conteos de filas
y contratos y la suma en pesos enteros de las filas con importe (nulo si no
hay importe). Se excluyen identificadores y fechas individuales.
En multas SECOP I, `meta.json` cuenta cruces con proveedores del corte
general. `sanciones.json` consulta también entidades por rol y parte solo
de contratos de SECOP II.

### Cobertura de Croma

Se consultaron el [OpenAPI público](https://usecroma.com/openapi.json) y la
[plantilla del organizador](https://github.com/croma-labs/croma-clickhouse/blob/main/src/lib/croma.ts).
`bun run scripts/datos/sondear-croma.ts` requiere la credencial en el entorno.
La tabla se midió una vez el 12 de diciembre de 2026 con el script de sondeo. Se realizó una consulta por ruta, 21 en total con límite de 80. Los resultados describen
la disponibilidad de las rutas para una muestra jurídica del corte. No
permiten extrapolar cobertura, certificar antecedentes ni identificar personas.
Las rutas de la tabla tienen prefijo `/co/` y sufijo `/v1`.

| Fuente y aporte | Acceso | Llave | Estado y conteo medido |
|---|---|---|---|
| DANE · `dane/census-municipalities`, `dane/municipal-ipm` | Clave Croma | DIVIPOLA | Integrada en la extracción territorial independiente. 476 registros de cada fuente en 11 departamentos. |
| Registro · `rues/entity-by-nit`, `secop/suppliers-search`, `secop/profile` | Clave Croma | NIT proveedor | Sondeadas, utilizables. 1 coincidencia por consulta. |
| `procuraduria/disciplinary-records`, `contaduria/state-delinquent-debtors` | Clave Croma | NIT proveedor | Sondeadas, sin resultado síncrono. 2 solicitudes HTTP 202, 0 certificados consultados. |
| `contraloria/fiscal-records` | Clave Croma | NIT proveedor | No disponible para NIT en el esquema consultado. 1 rechazo HTTP 400. |
| `supersociedades/company`, `financial-statements`, `filing-statements`, `insolvency-processes-search`, `supervised-entities-search` del mismo servicio | Clave Croma | NIT proveedor | Sondeadas, vacías para la muestra. 0 coincidencias en 5 consultas. |
| `dian-trade/profile` y estado fiscal DIAN | Clave Croma | NIT proveedor | 0 perfiles de comercio exterior en la muestra. No hay consulta pública de estado del RUT en el catálogo. El perfil de facturación requiere una cuenta conectada. |
| `secop/contract`, `secop/contract-record`, `secop/modifications-search` | Clave Croma | ID contrato | Sondeadas, utilizables. 2 fichas encontradas y 1 modificación. |
| `secop/process`, `secop/process-record`, `secop/processes-search` | Clave Croma | Aviso, ID proceso, NIT entidad | Sondeadas, utilizables. 2 fichas encontradas. La búsqueda por entidad llegó al tope de 1.000, no se usa como total. |
| `secop/awards-search`, `secop/bidders-search`, `secop/sanctions-search` | Clave Croma | Proceso o NIT proveedor | Sondeadas, vacías. 0 coincidencias en 3 consultas de la muestra. |

## Necesidad territorial

[`necesidad.json`](../public/datos/sismo/necesidad.json) reúne los municipios
de cada departamento presente en `territorio.json`, incluidos los que no
tienen contratos en el conjunto. Se cruza por código DIVIPOLA de cinco
dígitos. El catálogo aporta el nombre oficial y el departamento.

| Fuente del DANE vía [Croma](https://github.com/croma-labs/croma-clickhouse/blob/main/src/lib/croma.ts) | Datos |
|---|---|
| `/co/dane/census-municipalities/v1` | Población, hogares, viviendas y viviendas sin acueducto o sin energía del censo de 2018. |
| `/co/dane/municipal-ipm/v1` | Incidencia de pobreza multidimensional municipal (`ipm`) y rural (`ipmRural`), porcentajes de 0 a 100 del censo de 2018. El año figura en `fuente.anoIpm`. |

`bun run datos:necesidad` consulta ambas fuentes por departamento con la
credencial de Croma en el entorno. El proceso informa las llamadas consumidas,
se detiene al llegar a 80 y registra la hora de extracción en
`fuente.extraidoEn`. Un valor nulo indica que falta el dato para ese código.
En este corte, Nuevo Belén de Bajirá (27493) figura en DIVIPOLA y carece de
registros en ambas consultas.

El censo de 2018 sirve como referencia de condiciones previas al sismo. No
mide daños ni necesidades actuales. El municipio del contrato corresponde a
la entidad contratante y puede diferir del lugar de ejecución o entrega.

## Protección de datos personales (Ley 1581 de 2012)

Los archivos del corte combinado protegen los datos personales de ambas
plataformas. De la respuesta de Croma se proyectan solo los campos necesarios.
El nombre y el NIT del proveedor se toman únicamente para la categoría
`Nit de Persona Jurídica` con NIT societario válido. Los demás proveedores
se anonimizan antes de combinar las fuentes. El recuento de contratos
anonimizados queda en `meta.totales.contratosPersonaNatural`.

1. El script **nunca selecciona** de Socrata cuentas bancarias (`n_mero_de_cuenta`,
   `nombre_del_banco`, `tipo_de_cuenta`), representantes legales, ordenadores del
   gasto, supervisores, correos electrónicos, teléfonos ni direcciones.
2. Todo contrato cuyo `tipodocproveedor` sea distinto de `"NIT"`, cuyo NIT no
   pase la validación societaria DIAN (`canonicalizarNitJuridico`, base 9 en
   `8`/`9` y dígito de verificación válido cuando viene incluido) o cuya
   `organizacion_juridica` en RUES (`c82u-588k`) sea `PERSONA NATURAL` se guarda
   con `proveedor.tipo = "natural"`, `proveedor.nombre = null`, sin número de
   documento y con un identificador opaco secuencial (`pn-0001` en adelante,
   asignado por orden de `id_contrato`, nunca como hash del documento).
3. **Negación por defecto en `objeto`:** todo contrato de persona natural lleva
   `objeto: null`, evitando la exposición de direcciones de inmuebles, nombres o
   identificadores puntuados en contratos de arrendamiento o prestación de
   servicios. Para personas jurídicas de SECOP II se conserva `objeto` truncado a 280
   caracteres. En SECOP I se omite todo objeto libre porque puede mencionar a terceros.
4. `proveedores.json` incluye únicamente personas jurídicas con NIT societario
   validado (`canonicalizarNitJuridico`), que son registro mercantil público.
   Las señales de riesgo se redactan como hechos verificables en las fuentes,
   nunca como acusaciones.
5. `scripts/datos/sismo.test.ts` verifica estas invariantes sobre todos los
   archivos publicados en `public/datos/sismo/` en cada corrida de CI.

## Reproducción

Con PostgreSQL local migrado, `bun run datos:reproducir` genera
[`reproduccion.json`](../public/datos/sismo/reproduccion.json) sin consultar
servicios externos. Cada corrida crea un espacio nuevo del perfil
`fondo_milagro`, aplica los topes de la semilla y publica el archivo solo al
terminar. Se rechaza reutilizar el espacio. Solo el orquestador puede habilitar
una base alojada con `--hospedada` tras revisión. `motorCommit` identifica el último
commit que tocó el kernel o la ontología al generar el archivo. La reproducción
se actualiza al ejecutar el comando, no con cada cambio del motor.
`rubrosHuella` guarda la huella de contenido de `scripts/datos/rubros.ts` con
`git hash-object`. Si cambia ese archivo se debe regenerar la reproducción en
el mismo PR. `corteDatos` viene de la instantánea.

Primero el ejecutor compromete todos los montos positivos a nombre de las
entidades y luego intenta las asignaciones. Ambas fases siguen el orden de
firma y luego de ID. La base es el valor total contratado en el corte,
incluidos los contratos que no se pudieron evaluar. Los porcentajes por rubro
son valores de demostración. El actor se identifica por NIT cuando está disponible. El resumen
conserva las dependencias que comparten NIT con nombres distintos. La selección
de SECOP I carece de UNSPSC. Solo se puede inferir un rubro cuando basta
el tipo de contrato.

El límite acumulado por proveedor es un parámetro de demostración. El campo
`limites` publica el máximo aplicado, el número de bloqueos y el monto asociado.
Cada proveedor se inscribe en un espacio nuevo y recibe el máximo ordinario.
Estos resultados describen cómo operaría esta configuración de demostración
sobre registros públicos. Son señales para revisión humana antes de asignar recursos.

El rubro es una aproximación. Se usa el prefijo UNSPSC más largo y, si falta
correspondencia, el tipo de contrato. `PROVEEDOR_ACTIVIDAD_AJENA` compara el
CIIU del proveedor con las actividades asociadas al rubro aproximado.
Logística cubre transporte, almacenamiento y correo. Los servicios de gestión,
consultoría, comunicación o finanzas sin rubro compatible quedan sin evaluar.
La reserva queda fuera de la asignación.

| Rubro | Prefijos UNSPSC | Tipo en ausencia de correspondencia |
|---|---|---|
| AGUA | 831015 | |
| ALIMENTACION | 50, 9010, 931316 | |
| SALUD | 42, 85 | |
| AYUDA_NO_ALIMENTARIA | 56 | |
| ALOJAMIENTO | 9011, 721110 | Arrendamiento de inmuebles |
| ESCOMBROS | 76, 721415 | |
| VIAS | 721410, 721411 | |
| SERVICIOS | 83 | |
| EDUCACION | 86 | |
| LOGISTICA | 78 | |
| SIN_MAPEO | Los demás sin correspondencia | |

Los casos `no_evaluado` conservan valor y primer motivo aplicable en este orden
de prioridad. `MONTO_CERO` indica que las acciones exigen un monto positivo,
`PERSONA_NATURAL` que la identidad está protegida, `REGISTRO_INCOMPLETO` que
falta el NIT jurídico, la matrícula o el CIIU y `SIN_MAPEO` que falta rubro.
`totales.noEvaluados.porMotivo` cuenta cada contrato y su valor una sola vez.
Así, `SIN_MAPEO` incluye únicamente exclusiones por falta de rubro. El precio de referencia es **no evaluable** porque no hay
cantidades ni precios unitarios. La validación de personas naturales también
es **no evaluable**.

Para la inscripción simulada se conserva el NIT con su dígito de verificación
(calculado si falta), el CIIU y la fecha de matrícula RUES como aproximación
de la constitución. El representante figura como «No disponible en la fuente
pública», la lista de beneficiarios está vacía y la experiencia cuenta solo
contratos anteriores de la instantánea al inscribir. La falta de beneficiarios
publicados siempre deja la inscripción en revisión. Por eso ningún contrato
puede resultar permitido en esta reproducción. El motor usa `now()` para
la antigüedad y la oportunidad de la inscripción. No se reconstruye el reloj
de cada decisión. La acción no recibe la fecha de alta SECOP, el estado de
matrícula ni la renovación. `senalesRegistro` conserva los códigos de
`proveedores.json` por separado y nunca modifica la decisión.

| Alertas de la asignación | Origen | Interpretación en esta reproducción |
|---|---|---|
| `PROVEEDOR_EN_REVISION` | `dato_no_publico` | La falta de beneficiarios publicados basta para dejar pendiente la inscripción, incluso en empresas con experiencia. |
| `PRECIO_SIN_COMPARAR` | `dato_no_publico` | Faltan datos unitarios. |
| Las demás, incluidas `PROVEEDOR_ACTIVIDAD_AJENA`, `CUPO_EXCEDIDO` y `PROVEEDOR_SOBRE_MAXIMO` | `regla` | El motor aplicó un control de actividad, cupo u otra regla. |

Se conserva la decisión de asignación del motor o el bloqueo de inscripción si
impide asignar. `soloPorDatoNoPublico` exige que todas las alertas de la revisión
sean de ese origen. Si concurre otra regla, la revisión cuenta una vez en
`porRegla`. Un contrato puede contribuir a varios códigos de `porAlerta`.
