# Control Vivo

Control Vivo comprueba si una compra de emergencia cabe en el presupuesto antes de asignarle recursos. Antes de registrar un pago, exige una factura que cuadre con la asignación y una constancia de lo recibido. La ciudadanía puede consultar contratos, facturas y pagos publicados en SECOP II.

**Entrega para el jurado:** todos los enlaces y los seis pasos del recorrido guiado (5 min sugeridos) en una sola URL en [control-vivo.vercel.app/entrega](https://control-vivo.vercel.app/entrega) ([tabla y guía en el repositorio](docs/entrega/enlaces.md)).

## Consultar Control Vivo

| Entrada | Qué puede consultar |
| --- | --- |
| [Consultar por WhatsApp](https://control-vivo.vercel.app/#agente) | Pulse «Consultar por WhatsApp». Puede preguntar «¿Qué han contratado en Calima El Darién por el temblor?» y luego «¿Y ya lo pagaron?». El agente consulta el corte de SECOP II y conserva el contexto de la conversación. |
| [Vista ciudadana](https://control-vivo.vercel.app/vista) | Busca por proveedor, entidad, municipio o contrato. Consulta los montos, abre el expediente de SECOP II o [descarga el corte en OCDS](docs/datos-abiertos-ocds.md). |
| [Atlas de datos](https://control-vivo.vercel.app/atlas) | En **Flujo**, selecciona una fuente de financiación para seguir los recursos hasta lo facturado y pagado según SECOP II. **Territorio** y **Proveedores** permiten explorar el corte por municipio y por proveedor. |
| [Entrada a la Mesa de Control](https://control-vivo.vercel.app/mesa) | Requiere iniciar sesión. Para el jurado: cuenta de evaluación entregada aparte. |

Antes de enviar por WhatsApp, el servidor revisa el borrador, incluidas las cifras y los enlaces. Si la corrección tampoco pasa el control, el canal usa una plantilla. [Guarda de salida](apps/web/lib/agente/guarda-salida.ts) · [Prueba de conversación y respaldo](apps/agente/tests/whatsapp.test.ts).

La [guía del jurado](docs/entrega/criterios.md) enlaza cada criterio del reto con una pantalla y una prueba.

## Qué pasa con una compra

1. **Entra o sale presupuesto.** Cada aporte vigente de un actor cuenta para el total. El tope en pesos de cada rubro es su porcentaje de ese total, redondeado hacia abajo al peso. Lo usado es la suma de lo apartado, contratado y pagado. [Aportes y retiros](packages/kernel/src/handlers/presupuesto/compromisos.ts) · [Cálculo del cupo](packages/ontology/src/cupo.ts).
2. **Un retiro deja un rubro sobre el tope.** El disponible baja a cero. El exceso aparece como *sin respaldo*, se conserva lo ya asignado y se bloquean nuevas asignaciones. Un aporte o un traslado de porcentaje puede cubrir el faltante. El traslado entre rubros se hace en una acción que guarda los porcentajes anterior y nuevo, el motivo y el usuario. [Reasignación de topes](packages/kernel/src/handlers/presupuesto/topes.ts).
3. **Se inscribe el proveedor.** El registro sigue abierto después del plazo ordinario, con un máximo acumulado menor para quien llega tarde. La inscripción se rechaza si el dígito de verificación del NIT es inválido o si hay una coincidencia con la lista restrictiva simulada. Validar el dígito no acredita el RUT. La falta de experiencia o de beneficiarios finales declarados deja al proveedor en revisión. [Inscripción](packages/kernel/src/handlers/compras/proveedores.ts) · [Reglas](packages/ontology/src/verificaciones.ts).
4. **Se aparta el cupo.** El ordenador solicita la asignación. Si supera el disponible, el máximo del proveedor o el umbral de sobrecosto de un artículo con referencia, la regla bloquea antes de apartar dinero. Un proveedor rechazado tampoco pasa. Uno en revisión puede reservar cupo con alerta. Solo se compara el precio de artículos del catálogo. [Asignación](packages/kernel/src/handlers/presupuesto/asignaciones.ts) · [Referencias de precios](docs/precios-de-referencia.md).
5. **Se registra la factura.** Debe corresponder al proveedor contratado. Se bloquea si repite el CUFE o la combinación de emisor, número normalizado y tipo, o si el acumulado supera lo asignado. Una factura parecida queda en revisión y requiere resolución antes del pago. [Facturas](packages/kernel/src/handlers/compras/facturas.ts).
6. **Se registra el recibido.** Quien solicitó la asignación no puede aprobarla. Quien la solicitó o aprobó tampoco puede registrar la entrega. Sin recibido se levanta la alerta para que la entidad competente actúe (Contraloría, Procuraduría, acción popular o medida cautelar, según el caso). Las organizaciones privadas que se adhieren se comprometen a no pagar con una alerta abierta y a pagar solo lo recibido. Una entrega parcial habilita solo la proporción recibida y retiene el resto. La Mesa registra el pago en su base de datos. [Aprobación](packages/kernel/src/handlers/presupuesto/asignaciones.ts) · [Recibidos y pagos](packages/kernel/src/handlers/compras/entregas.ts).
7. **Se puede reconstruir la decisión.** Simular ejecuta las reglas y revierte la transacción. Al confirmar, el motor guarda la decisión y sus alertas, incluso si bloquea el intento. Cada evento incluye la huella del anterior. La Mesa recalcula la cadena para detectar alteraciones. [Ejecutor](packages/kernel/src/ejecutor.ts) · [Cadena de eventos](packages/kernel/src/espina.ts).

## Datos públicos y verificaciones

El Atlas usa contratos públicos de SECOP II firmados desde el sismo del 10 de agosto de 2026 cuyo objeto o descripción contiene «sismo» o «terremoto». El filtro textual admite falsos positivos. La fecha de corte, el filtro exacto y los totales se pueden consultar en los campos `corteDatos`, `filtro` y `totales` de [meta.json](apps/web/public/datos/sismo/meta.json). [Script de extracción](scripts/datos/sismo.ts). Las señales describen hechos de registros públicos y por sí solas no prueban una irregularidad.

El censo y la pobreza multidimensional del DANE aportan contexto por municipio. El municipio corresponde a la entidad contratante y puede diferir del lugar de entrega. Los nombres de entidades y proveedores se conservan tal como los publica SECOP II. [Fuentes, cruces y límites](docs/fuentes-de-datos.md).

**RUES y DIAN.** La portada identifica estas verificaciones como simuladas. La consulta simulada al RUES no comprueba la matrícula. La verificación simulada de DIAN revisa el formato del CUFE. Si hay una consulta real autorizada, la acción indica la fuente del resultado. [Portada](apps/web/components/landing/relato.tsx) · [Selector de fuentes](packages/kernel/src/verificaciones/puerto.ts) · [Comprobación de la factura](packages/kernel/src/handlers/compras/facturas.ts).

## Ejecutar en local

Desde la raíz del monorepo, usa Bun 1.4.2 (Node 24 para el agente) y prepara PostgreSQL local siguiendo [.env.example](.env.example). Copia la plantilla y configura en tu copia privada `DATABASE_URL`, `BETTER_AUTH_SECRET` y `BETTER_AUTH_URL` (la URL local de la aplicación). Puedes dejar vacía la clave de Croma para trabajar en simulación.

```sh
bun install
cp .env.example .env.local
# Configura las variables locales antes de migrar.
bun run db:migrate
bun run dev
```

El [escenario de pruebas](scripts/demo/escenario.ts) usa datos ficticios y queda fuera de las rutas públicas. La Vista ciudadana y el Atlas leen el corte publicado sin necesidad de sembrar la base.

Abre la dirección local que indica el servidor. Para verificar la instalación, ejecuta `bun run check`, `bun test` y `bun run build`. Las pruebas del motor crean esquemas temporales en PostgreSQL. [Comandos del proyecto](package.json) · [Verificación en CI](.github/workflows/ci.yml).

## Arquitectura

Next.js sirve las pantallas y Better Auth resuelve la sesión. Las acciones de gasto pasan por una sola ruta. La ontología define roles, entradas y reglas de cupo. El motor bloquea la fila de la emergencia en PostgreSQL mientras decide, para que dos solicitudes concurrentes no consuman el mismo saldo. Los importes se manejan en pesos enteros. [Ruta de escritura](apps/web/app/api/actions/%5BactionId%5D/route.ts) · [Ontología](packages/ontology/src/acciones/contrato.ts) · [Motor](packages/kernel/src/ejecutor.ts).

## Equipo J&C

Control Vivo se presentó al [reto Reconstrucción, planteado por el PNUD y SIGOB](https://hack.usecroma.com/retos/gasto-de-la-emergencia).
