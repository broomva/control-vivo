# Fuentes de datos del sismo (10 de agosto de 2026)

Este documento describe el mapa de fuentes que alimenta la instantánea
reproducible de **Control Vivo** (`public/datos/sismo/`), generada por
`bun run datos:sismo` (`scripts/datos/sismo.ts`) contra los conjuntos públicos
de `datos.gov.co` (Socrata SoQL, sin llave de API).

El reto corresponde a la emergencia declarada por el **Decreto 1261 del 19 de
agosto de 2026** tras el sismo del **10 de agosto de 2026**. Como señala la
página del reto, los contratos del sismo no comparten un identificador único en
SECOP; por eso la instantánea usa un filtro textual conservador y auditable
(`meta.json -> filtro`) y separa los universos no equivalentes.

Todas las cifras que se muestran aquí provienen de `public/datos/sismo/meta.json`
(corte **2026-12-12**, última actualización de `jbjy-vk9h` el
`2026-12-12T19:04:30.000Z`) o de la corrida directa del script.

## Criterio del núcleo y conjunto separado

- **Núcleo conservador (`public/datos/sismo/contratos.json`):** contratos en
  `jbjy-vk9h` con `fecha_de_firma >= '2026-08-10T00:00:00'` cuyo
  `objeto_del_contrato` o `descripcion_del_proceso` mencione `TERREMOTO` o
  `SISMO`. Resultado en el corte `2026-12-12`: **979 contratos**, **123
  entidades**, **176 proveedores jurídicos (NIT societario)**, **769 contratos
  de persona natural** (761 Cédula de Ciudadanía + 4 registros con
  `tipodocproveedor` distinto de NIT + 4 comerciantes marcados como NIT en
  SECOP cuya identificación es cédula o cuya `organizacion_juridica` en RUES es
  `PERSONA NATURAL`), **74 municipios DIVIPOLA**, **COP 237.978.857.557**
  contratados, **COP 27.443.916.214** facturados y **COP 20.177.191.226**
  pagados.
- **Conjunto separado (no mezclado en `public/datos/sismo/`):** contratos
  firmados desde `2026-08-10` con justificación `Urgencia manifiesta` en los
  departamentos afectados que no caen en el filtro textual anterior. En la
  misma corrida de `bun run datos:sismo`: **751 contratos**, **COP
  947.023.326.633** contratados y **COP 37.138.367.290** pagados. Se reporta
  aparte para no atribuir al sismo urgencias de otro origen.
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
| SECOP II · Contratos Electrónicos | Agencia Nacional de Contratación Pública - Colombia Compra Eficiente | `jbjy-vk9h` · <https://www.datos.gov.co/resource/jbjy-vk9h.json> | Universo central de contratos del sismo (979 filas): entidad, valor, facturado, pagado, 6 fuentes de recursos, modalidad, UNSPSC y estado | (1), (2), (4), (5), (6) | `id_contrato`, `nit_entidad`, `documento_proveedor` | `2026-12-12` | Sin identificador común de emergencia; 43 filas traen `ciudad` o `departamento = "No Definido"` y se resuelven a DIVIPOLA por sede/nombre de la entidad; 16 contratos no desagregan fuentes de financiación (van a `sin_desagregar`). |
| SECOP II · Proveedores Registrados | Colombia Compra Eficiente | `qmzu-gj57` · <https://www.datos.gov.co/resource/qmzu-gj57.json> | Fecha de inscripción del proveedor en SECOP II (`fecha_creacion`) y categoría principal (171 registros cruzados) | (3) | `nit` (y respaldo por `codigo_proveedor` y base 9 dígitos) | `2026-12-12` | No todos los NIT contratistas figuran bajo el mismo formato con o sin dígito de verificación; 23 proveedores jurídicos se registraron el `2026-08-10` o después (`REGISTRO_SECOP_POSTERIOR`). |
| RUES abierto · Personas Naturales, Jurídicas y ESAL | Confecámaras | `c82u-588k` · <https://www.datos.gov.co/resource/c82u-588k.json> | Fecha de matrícula (`fecha_matricula`), CIIU principal (`cod_ciiu_act_econ_pri`), `estado_matricula`, `ultimo_ano_renovado` y `organizacion_juridica` (176 registros cruzados) | (3) | `numero_identificacion` (exacto y base 9 dígitos para NIT jurídicos de 10 dígitos) | `2026-12-11` | Corte abierto con rezago; 27 de 176 NIT societarios no aparecen (`SIN_REGISTRO_ABIERTO`, no es prueba de irregularidad: incluye entidades públicas y esquemas asociativos). Los traslados de cámara crean una fila nueva; se toma la fecha de matrícula más antigua para `EMPRESA_RECIENTE`. |
| SECOP II · Rubros Presupuestales | Colombia Compra Eficiente | `cwhv-7fnp` · <https://www.datos.gov.co/resource/cwhv-7fnp.json> | Desagregación por rubro presupuestal (`codigo`, `nombre`, `valor_actual`) por contrato | (2), (4), (6) | `id_contrato` | `2026-11-27` | **Brecha real:** su histórico abierto solo contiene registros hasta `anno = 2022` (0 cruces para contratos de 2026). Por eso el flujo usa las 6 columnas de financiación de `jbjy-vk9h`. |
| SECOP II · Adiciones | Colombia Compra Eficiente | `cb9c-h8sn` · <https://www.datos.gov.co/resource/cb9c-h8sn.json> | Conteo y traza de adiciones y modificaciones a contratos del núcleo (287 filas cruzadas) | (4), (6) | `id_contrato` | `2026-12-11` | Registra modificaciones de plazo, valor o condiciones sin separar siempre el monto en columna numérica propia. |
| Multas y Sanciones SECOP I | Colombia Compra Eficiente | `4n4q-k399` · <https://www.datos.gov.co/resource/4n4q-k399.json> | Sanciones en firme por contratista (`SANCION_PREVIA`) | (3) | `documento_contratista` (NIT exacto, base 9 dígitos, 10 dígitos con DV y formato `NIT-DV`) | `2026-11-25` | Solo cubre SECOP I histórico (0 coincidencias en los 176 NIT jurídicos del conjunto). No reemplaza antecedentes de Procuraduría ni Contraloría. |
| DANE · DIVIPOLA códigos municipios | DANE | `gdxc-w37w` · <https://www.datos.gov.co/resource/gdxc-w37w.json> | Catálogo oficial de 1 122 municipios y áreas no municipalizadas (`packages/ontology/src/datos/divipola.json`) | (1), (4), (6) | `cod_mpio` (5 dígitos) y `(dpto, nom_mpio)` normalizado | `2025-01-24` | Los nombres en SECOP II usan variantes (`Bogotá`, `Cali`, `Santafé De Antioquia`, `Piendamó`) que se normalizan contra DIVIPOLA. |
| MinTIC · Resultados encuesta entidades Terremoto | Ministerio TIC | `v3tn-7h59` · <https://www.datos.gov.co/resource/v3tn-7h59.json> | Conteo agregado de entidades públicas afectadas por departamento y municipio (409 respuestas) | (1), (6) | Agregados por departamento/municipio | `2026-09-08` | Contiene columnas de correo y nombre de quien respondió; **nunca** se seleccionan ni almacenan. Solo sirve como referencia agregada de afectación institucional. |
| UNGRD · Emergencias V2 | UNGRD | `2343-nuqp` · <https://www.datos.gov.co/resource/2343-nuqp.json> | Registro histórico de emergencias y daños municipales | (1), (2) | `codificaci_n_segun_divipola` | `2026-11-06` | **Brecha registrada:** tras verificación directa solo contiene eventos de `2025` (6 506 filas, `2025-01-01` a `2025-12-31`). El sismo del 10 de agosto de 2026 no está cargado; no se usa en la instantánea. |
| TVEC · Compras por ítem y Consolidado | Colombia Compra Eficiente | `3hdv-smhz` y `rgxm-mmea` · <https://www.datos.gov.co/resource/3hdv-smhz.json> | Bandas de precios unitarios de referencia (p25, mediana, p75) para bloquear sobrecostos (ver `docs/precios-de-referencia.md`) | (4), (5) | Descripción curada y unidad de medida | `2026-12-01` | Refleja precios de Tienda Virtual (acuerdos marco/grandes superficies), no necesariamente logística directa en emergencia. |
| DIAN · Factura electrónica por CUFE (no abierta) | DIAN (vía Croma API) | Endpoint `co/dian/electronic-document` (Croma API) | Verificación en vivo de existencia, emisor y valor de factura electrónica por CUFE | (5), (6) | `cufe` (96 hex) | En vivo (consulta bajo demanda) | **No abierta; integración pendiente de llave.** En el kernel actual el formato del CUFE y la verificación DIAN corren en modo simulado y están etiquetados como simulados en la interfaz. |
| RUES en vivo (no abierto) | Confecámaras (vía Croma API) | Endpoint `co/rues/entity-by-nit` (Croma API) | Estado mercantil, renovación y actividad económica en tiempo real por NIT | (3) | `nit` | En vivo (consulta bajo demanda) | **No abierta; integración pendiente de llave.** Mientras se activa, la instantánea usa el corte abierto `c82u-588k` y el kernel marca la verificación en vivo como simulada. |
| Antecedentes Procuraduría y Contraloría (no abiertos) | Procuraduría / Contraloría (vía Croma API) | Endpoints de antecedentes en Croma API | Inhabilidades disciplinarias y responsabilidad fiscal vigentes | (3) | `nit` / documento | En vivo (consulta bajo demanda) | **No abiertos; integración pendiente de llave.** El corte abierto solo cubre multas SECOP I (`4n4q-k399`), lo cual se declara explícitamente. |
| SIIF Nación (no abierto) | Ministerio de Hacienda y Crédito Público | Sin endpoint público abierto | Ejecución presupuestal de caja (CDP, RP, obligación y orden de pago del PGN) | (2), (5), (6) | Código de rubro / RP / contrato | No disponible en abierto | **No abierto.** Control Vivo no puede leer pagos de tesorería en vivo desde SIIF; depende de `valor_facturado` y `valor_pagado` reportados en SECOP II y de los recibidos registrados en el propio kernel. |
| Fondo Milagro (fideicomiso de derecho privado) | Fideicomiso privado / gestión de reconstrucción | Sin conjunto abierto de contratos | Contratación y giros ejecutados por fuera del régimen público de SECOP | (1), (2), (4), (6) | N/A | No disponible en abierto | **Punto ciego real que el producto busca cerrar:** al operar bajo derecho privado no publica contratos en SECOP II ni en `datos.gov.co`. Control Vivo obliga a registrar cada actor y asignar con cupo dentro de la misma mesa de control. |

## Protección de datos personales (Ley 1581 de 2012)

De los 979 contratos del núcleo, 761 corresponden a Cédula de Ciudadanía, 4 a
otros tipos distintos de NIT y 4 a comerciantes registrados en SECOP II como
`NIT` pero cuya identificación corresponde a cédula de persona natural o figura
como `PERSONA NATURAL` en RUES (769 contratos de persona natural en total).
Para proteger datos personales en un repositorio y sitio públicos:

1. El script **nunca selecciona** de Socrata cuentas bancarias (`n_mero_de_cuenta`,
   `nombre_del_banco`, `tipo_de_cuenta`), representantes legales, ordenadores del
   gasto, supervisores, correos electrónicos, teléfonos ni direcciones.
2. Todo contrato cuyo `tipodocproveedor` sea distinto de `"NIT"`, cuyo NIT no
   tenga formato de persona jurídica DIAN (`^[89]\d{8,9}$`) o cuya
   `organizacion_juridica` en RUES (`c82u-588k`) sea `PERSONA NATURAL` se guarda
   con `proveedor.tipo = "natural"`, `proveedor.nombre = null`, sin número de
   documento y con un identificador opaco secuencial (`pn-0001` en adelante,
   asignado por orden de `id_contrato`, nunca como hash del documento).
3. `objeto` se recorta a un máximo de 280 caracteres y se anula (`null`) en
   contratos de persona natural si contiene cualquier secuencia de 6 o más
   dígitos seguidos.
4. `proveedores.json` incluye únicamente personas jurídicas con NIT societario
   (`^[89]\d{8,9}$`), que son registro mercantil público. Las señales de riesgo
   se redactan como hechos verificables en las fuentes, nunca como acusaciones.
5. `scripts/datos/sismo.test.ts` verifica estas invariantes sobre todos los
   archivos publicados en `public/datos/sismo/` en cada corrida de CI.
