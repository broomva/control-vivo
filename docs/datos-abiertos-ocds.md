# Descarga de compras en OCDS 1.1

[Descargar el JSON](/api/publico/ocds) desde la aplicación con `GET /api/publico/ocds`.
La ruta pública entrega `control-vivo-secop-ocds.json` con una entrega (*release*)
por contrato de SECOP II en el corte de la Vista ciudadana. No requiere sesión ni
acepta un espacio como parámetro. Sin contratos disponibles responde HTTP 204.

El prefijo `ocds-provisional-` carece de registro
ante Open Contracting Partnership. Antes de publicar datos oficiales se debe
[registrar un prefijo](https://standard.open-contracting.org/1.1/es/schema/identifiers/).

La prueba valida el JSON contra los esquemas oficiales de
[paquete](https://standard.open-contracting.org/schema/1__1__5/release-package-schema.json)
y [entrega](https://standard.open-contracting.org/schema/1__1__5/release-schema.json)
de OCDS 1.1.5. Este resultado acredita la estructura del archivo. No certifica
la conformidad integral, la validez jurídica de una compra ni al publicador.

## Cómo leer el archivo

El paquete muestra una sola instantánea. Al comparar dos cortes, identifique
el mismo contrato por `ocid` y evite sumar dos veces su valor.

| Campo OCDS | Fuente y alcance |
| --- | --- |
| `uri`, `publishedDate` | URL sin parámetros y fecha de extracción del corte. |
| `ocid`, `id`, `date` | Prefijo provisional e ID del contrato. La entrega agrega la fecha de extracción. |
| `tag`, `initiationType` | Adjudicación y contrato. El código de inicio `tender` del esquema no determina la modalidad de selección. |
| `parties`, `buyer`, `awards[].suppliers` | Nombres e identificadores estables de cada parte: `CO-NIT-<nit>` (con `identifier` en `parties`) únicamente para entidades con NIT público y personas jurídicas verificadas mediante `esPersonaJuridica` y registro RUES; `CO-SECOP-<codigo>` a partir del código opaco de proveedor de SECOP II para personas naturales y registros sin verificación jurídica; `CO-PARTE-<contrato>` cuando falta código de proveedor; `CO-ENT-<hash16>` (sobre código DIVIPOLA y nombre público) si la entidad no publica NIT; y `CO-HASH-<hash16>` sobre UUID internos en descargas de la Mesa. Nunca se deriva ni se publica un identificador a partir de un documento de identidad, y la exportación rechaza entradas numéricas o con forma de documento en partes no jurídicas. |
| `awards[].id`, `contracts[].awardID`, `contracts[].id` | El ID de SECOP II relaciona contrato y adjudicación en este corte. |
| `value` | Mismo valor contratado en pesos enteros COP en ambos bloques. |
| `contracts[].dateSigned`, `description` | Fecha de firma con precisión de día, representada a medianoche de Colombia, y extracto del objeto si está disponible. |

Se omiten códigos internos de rubros, facturas, CUFE y soportes de la Mesa.
Los montos agregados de SECOP II no acreditan giros individuales ni la terminación jurídica.

## Prueba reproducible

Desde la raíz, ejecute `bun test apps/web/app/api/publico/ocds/route.test.ts`.
La prueba compara nombres y valores con el corte y valida el paquete sin red con las
[copias oficiales y su licencia](../packages/kernel/src/lecturas/tests/fixtures/ocds/README.md).
