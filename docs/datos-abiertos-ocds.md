# Descarga de compras en OCDS 1.1

[Descargar el JSON](/api/publico/ocds) desde la aplicación con `GET /api/publico/ocds`.
La ruta pública entrega `control-vivo-demo-ocds.json` con una entrega (*release*)
por asignación de la Vista Ciudadana. No requiere sesión ni admite elegir otro
espacio. Si todavía no hay compras, responde HTTP 204 porque el esquema exige
al menos una entrega.

**Los datos son ficticios.** El nombre del publicador en `publisher.name`
identifica la demostración. El prefijo `ocds-provisional-` carece de registro
ante Open Contracting Partnership. Antes de publicar datos oficiales se debe
[registrar un prefijo](https://standard.open-contracting.org/1.1/es/schema/identifiers/).

La prueba valida el JSON contra los esquemas oficiales de
[paquete](https://standard.open-contracting.org/schema/1__1__5/release-package-schema.json)
y [entrega](https://standard.open-contracting.org/schema/1__1__5/release-schema.json)
de OCDS 1.1.5. Este resultado acredita la estructura del archivo. No certifica
la conformidad integral, la validez jurídica de una compra ni al publicador.

## Cómo leer el archivo

La lectura usa una sola instantánea de PostgreSQL, en modo de solo lectura.
El paquete muestra el corte actual. Para comparar dos cortes, identifique
la misma compra por `ocid` y evite sumar dos veces su valor.

| Campo OCDS | Dato de Control Vivo y alcance |
| --- | --- |
| `uri`, `version`, `publishedDate` | URL de descarga sin parámetros, versión `1.1` y fecha del último evento no bloqueado del espacio. Si falta el evento se usa la creación de la última asignación. |
| `ocid`, `id`, `date` | Prefijo provisional y UUID de la asignación. El identificador de entrega agrega la fecha del corte, común al paquete. El corte puede cambiar por otra compra del espacio. |
| `tag`, `initiationType` | Las etiquetas indican adjudicación, cancelación, contrato o ejecución según los datos presentes. `tender` es el único código de inicio admitido por el esquema. El [ejemplo oficial de compra directa](https://github.com/open-contracting/standard/blob/1__1__5/docs/examples/easy-releases/worked-example-1/4-contract.json) también lo usa. Por sí solo no indica la modalidad de selección. |
| `planning.budget.description` | Nombre público del rubro. Se excluye el código interno. |
| `parties`, `buyer`, `awards[].suppliers` | El comprador es el actor a cuyo nombre figura la asignación. El proveedor es el registrado en ella. La bolsa es común y no permite atribuir el pago a un aporte específico. |
| `awards[].id`, `status`, `value` | La asignación relaciona al proveedor con un monto. Si está apartada, la propuesta queda pendiente (`pending`). Si se aprobó y sigue vigente, queda activa (`active`). Si se anuló, queda cancelada (`cancelled`). |
| `contracts[].id`, `awardID`, `value` | Solo para asignaciones contratadas o pagadas. El UUID vincula la compra aprobada con su adjudicación. El valor corresponde al monto original en pesos enteros, moneda `COP`. |
| `awards[].items`, `contracts[].items` | Clave y nombre genérico del catálogo de precios cuando `normalizarItem` reconoce el concepto completo. Sin coincidencia se omite el ítem. |
| `contracts[].implementation.milestones` | Un hito por registro de factura válida o de recibido, con su UUID y fecha de registro. `met` acredita el registro, incluso si la entrega fue parcial. Solo cuentan facturas que pasan `facturaCuentaComoFacturada`. |
| `contracts[].implementation.transactions` | UUID, fecha, valor en COP y referencia al proveedor por cada giro registrado. La retención y el valor facturado no se suman como pagos. |

Para cuadrar con `leerTablero`, sume los valores de los contratos y compárelos
con `contratadaCop + pagadaCop` de todos los rubros. La suma de las transacciones
debe coincidir con `pagadaCop`. Los valores de adjudicación y contrato representan
la misma compra. Los importes se serializan como números JSON enteros sin pasar
por punto flotante. Use un lector que conserve la precisión de los enteros.

## Qué se reserva y qué falta

- Cada registro pasa por `partePublica`. Solo se publica el nombre si hay declaración
  expresa de persona jurídica. Si algún registro del mismo documento en el
  espacio queda oculto, se ocultan todos los nombres asociados. La comparación
  ignora puntos y espacios y toma la base antes del guion. Sin guion no se adivina el dígito de verificación. Basta que coincidan los primeros nueve dígitos o el documento completo sin separadores. Cada parte oculta conserva únicamente su
  rol y una referencia local a la compra, independiente de su documento e id.
- Se excluyen documentos de identidad, direcciones, identificadores de las partes,
  CUFE, números de factura, usuarios, evidencias, conceptos, unidades y demás
  textos libres. Los nombres públicos de rubros y del catálogo son las etiquetas
  de los bienes y del presupuesto.
- No se registra un proceso de selección, ofertas ni pliegos. Por eso se omite
  el bloque `tender`. No se presupone una licitación ni una modalidad directa.
- La aprobación interna no documenta la firma de todas las partes. El pago total
  tampoco acredita la terminación jurídica. Por eso se omiten `contracts[].dateSigned`
  y `contracts[].status`. El estado de la asignación se refleja en la adjudicación,
  la presencia del contrato y sus giros.
- Se omiten archivos de soporte y enlaces privados. Los hitos no exponen el
  detalle de la factura ni la identidad del receptor. La descarga solo cubre
  compras de la plataforma y excluye el Atlas de SECOP.

## Prueba reproducible

Desde la raíz, con PostgreSQL de pruebas disponible, ejecute
`bun test packages/kernel/src/lecturas/ocds.test.ts`. La prueba crea y descarta
un esquema, ejecuta acciones y valida el resultado sin red con las
[copias oficiales y su licencia](../packages/kernel/src/lecturas/tests/fixtures/ocds/README.md).
