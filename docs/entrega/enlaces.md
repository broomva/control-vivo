# Entrega para el jurado: enlaces y recorrido guiado

<!-- Fuente: README.md (Reto Reconstrucción, PNUD y SIGOB) y docs/entrega/criterios.md (pesos de la rúbrica oficial: Impacto público 30 %, Solución técnica 25 %, Innovación 20 %, Viabilidad 15 %, Pitch 10 %; escala de 1 a 5). -->
<!-- Fuente: apps/web/public/datos/sismo/meta.json (corteDatos: 2026-12-12, contratos: 979, entidades: 123, entidadesNit: 109, municipios: 74, proveedoresJuridicos: 143, valorCop: 237978857557, facturadoCop: 27443916214, pagadoCop: 20177191226). -->
<!-- Fuente: apps/web/components/landing/relato.tsx (constante WHATSAPP: https://wa.me/12053515343?text=Hola%2C%20quisiera%20consultar%20el%20gasto%20de%20la%20emergencia). -->
<!-- Fuente: docs/datos-abiertos-ocds.md (descarga GET /api/publico/ocds, archivo control-vivo-secop-ocds.json, OCDS 1.1 validado contra esquemas 1.1.5, prefijo ocds-provisional-). -->
<!-- Fuente: packages/ontology/src/cupo.ts (BPS_TOTAL = 10 000, fórmula tope = floor(total × bps / 10 000), usado = apartada + contratada + pagada, disponible y sinRespaldo). -->
<!-- Fuente: packages/ontology/src/verificaciones.ts (dígito de verificación módulo 11 de la DIAN, empresa menor a 12 meses, lista restrictiva simulada, inscripción ordinaria y tardía). -->

Esta misma guía está publicada en una sola página web en [control-vivo.vercel.app/entrega](https://control-vivo.vercel.app/entrega).

**Control Vivo** es la propuesta del equipo J&C para el [reto Reconstrucción, planteado por el PNUD y SIGOB](https://hack.usecroma.com/retos/gasto-de-la-emergencia). Su núcleo responde a los dos puntos que más pesan en la evaluación: el **cupo dinámico por rubro** cuando entra o sale presupuesto, y las **alertas y bloqueos previos** sobre proveedores, precios de referencia, facturas y recibidos antes de girar un peso.

**Criterios oficiales del reto** (calificación de 1 a 5; fuente: [criterios.md](criterios.md)): **Impacto público 30 %**, **Solución técnica 25 %**, **Innovación 20 %**, **Viabilidad 15 %** y **Pitch 10 %**.

## Tabla de enlaces para el jurado

| Destino | Enlace | Qué mirar en 30 segundos | Criterio que cubre | Estado |
| --- | --- | --- | --- | --- |
| **Portada** | [control-vivo.vercel.app](https://control-vivo.vercel.app) | Recorra las escenas: cifras reales del corte SECOP II al `2026-12-12` (`979` contratos en `74` municipios), la regla visual del cupo dinámico (`Tope = fondo vigente × porcentaje del rubro`), la marca explícita de consultas DIAN y RUES simuladas y el botón de WhatsApp. | Pitch (10 %), Viabilidad (15 %), Impacto público (30 %) | En vivo |
| **Vista Ciudadana** | [control-vivo.vercel.app/vista](https://control-vivo.vercel.app/vista) | Sin iniciar sesión, busque «Calima» o cualquier municipio, entidad, proveedor o número de contrato. Compare lo contratado, facturado y pagado, y abra el expediente oficial en SECOP II. | Impacto público (30 %), Viabilidad (15 %) | En vivo |
| **Atlas de datos** | [control-vivo.vercel.app/atlas](https://control-vivo.vercel.app/atlas) | En **Flujo**, seleccione una fuente de financiación para seguir los recursos públicos del corte (`$ 237.978.857.557` contratados, `$ 27.443.916.214` facturados y `$ 20.177.191.226` pagados según SECOP II). Cambie a **Territorio** y **Proveedores** para explorar los `74` municipios y `143` proveedores jurídicos. | Impacto público (30 %), Solución técnica (25 %) | En vivo |
| **Mesa de Control** | [control-vivo.vercel.app/mesa](https://control-vivo.vercel.app/mesa) vía [/entrar](https://control-vivo.vercel.app/entrar) (cuenta de evaluación **entregada por separado**) | Revise el saldo por rubro (tope, usado, disponible y *sin respaldo*), simule una acción en [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), abra [/mesa/alertas](https://control-vivo.vercel.app/mesa/alertas) para los bloqueos y confirme `✓ Cadena íntegra` en [/mesa/espina](https://control-vivo.vercel.app/mesa/espina). | Impacto público (30 %), Solución técnica (25 %), Innovación (20 %) | En vivo |
| **API abierta OCDS 1.1** | [control-vivo.vercel.app/api/publico/ocds](https://control-vivo.vercel.app/api/publico/ocds) | Descargue `control-vivo-secop-ocds.json` sin sesión: una entrega (*release*) por contrato del corte SECOP II, validada en pruebas sin red contra los esquemas oficiales OCDS 1.1.5 (prefijo provisional `ocds-provisional-`; detalles en [datos-abiertos-ocds.md](../datos-abiertos-ocds.md)). | Viabilidad (15 %), Solución técnica (25 %) | En vivo |
| **Agente por WhatsApp** | [Consultar por WhatsApp](https://wa.me/12053515343?text=Hola%2C%20quisiera%20consultar%20el%20gasto%20de%20la%20emergencia) | Pregunte «¿Qué han contratado en Calima El Darién por el temblor?» y luego «¿Y ya lo pagaron?». Verifique que conserva el contexto sobre SECOP II y que la guarda de salida en el servidor controla cifras y enlaces antes de responder (con plantilla de respaldo si no pasa). | Innovación (20 %), Pitch (10 %), Impacto público (30 %) | En vivo |
| **Repositorio público** | [github.com/broomva/control-vivo](https://github.com/broomva/control-vivo) | Revise la regla pura del cupo ([cupo.ts](../../packages/ontology/src/cupo.ts)), las reglas de compras y facturas ([handlers/compras](../../packages/kernel/src/handlers/compras)), la cadena de eventos ([espina.ts](../../packages/kernel/src/espina.ts)) y la matriz de pruebas por criterio ([criterios.md](criterios.md)). | Solución técnica (25 %), Innovación (20 %), Viabilidad (15 %) | En vivo |

## Recorrido guiado de 5 minutos (ciclo completo del reto)

Este recorrido atraviesa en la Mesa de Control las seis piezas pedidas por el reto: **proveedor validado**, **rubro con tope**, **asignación respetando el cupo dinámico**, **factura**, **recibido** y **la alerta cuando no cuadra**. Todas las acciones permiten pulsar **Simular** (ejecuta las reglas y revierte la transacción sin guardar) antes de **Confirmar**.

### Acceso previo: entrar a la Mesa

- **Pantalla:** [/entrar](https://control-vivo.vercel.app/entrar) y luego [/mesa](https://control-vivo.vercel.app/mesa)
- **Cómo hacerlo:** ingrese con la cuenta de evaluación entregada por separado. Si el tablero aún no tiene aportes vigentes, en [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones) como **coordinador** ejecute primero **Registrar actor** y **Comprometer presupuesto** para cargar fondo disponible.

### 1. Proveedor validado

- **Pantalla:** [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones)
- **Rol y acciones:** **coordinador** u **ordenador** en **Inscribir proveedor** y **Verificar proveedor por fuente**; **aprobador** en **Resolver revisión del proveedor**.
- **Qué comprobar:** el motor valida el dígito de verificación del NIT (módulo 11 de la DIAN) y la lista restrictiva simulada, y revisa antigüedad (empresa menor a 12 meses), beneficiarios finales declarados y contratos previos. Un dígito de verificación inválido del NIT (sin que validarlo acredite el RUT) o una coincidencia en lista restrictiva se rechazan de inmediato; la falta de experiencia o de beneficiarios deja al proveedor en revisión hasta que un aprobador decida. Al ejecutar **Verificar proveedor por fuente**, el resultado indica de forma explícita si la fuente fue simulada o real.

### 2. Rubro con tope

- **Pantallas:** [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), [/mesa](https://control-vivo.vercel.app/mesa) y [/mesa/espina](https://control-vivo.vercel.app/mesa/espina)
- **Rol y acciones:** **coordinador** en **Crear rubro**, **Definir topes** y **Reasignar porcentaje**.
- **Qué comprobar:** cada rubro tiene un porcentaje entero en puntos básicos (suman `10 000`, equivalente a `100 %`) y un piso protegido. Un traslado de porcentaje en **Reasignar porcentaje** exige motivo, protege lo ya usado y registra en `/mesa/espina` los porcentajes anterior y nuevo junto con quién confirmó la operación.

### 3. Asignación respetando el cupo dinámico

- **Pantallas:** [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones) y [/mesa](https://control-vivo.vercel.app/mesa)
- **Rol y acciones:** **ordenador** en **Apartar cupo**; **aprobador** (persona distinta) en **Aprobar asignación**; **coordinador** en **Retirar compromiso** (en modo **Simular** o **Confirmar**).
- **Qué comprobar:** antes de apartar dinero, el motor contrasta el monto contra el disponible vigente en el panel **Cuadre en vivo**, contra el máximo acumulado del proveedor y contra el precio de referencia si el concepto pertenece al catálogo. Luego, pruebe el **cupo dinámico** simulando **Retirar compromiso** sobre un aporte vigente: el tope de cada rubro se recalcula hacia abajo al peso entero (`floor(total × bps / 10 000)`). Si un rubro queda sobre su nuevo tope, su disponible baja a cero, el exceso figura como *sin respaldo*, lo ya contratado se conserva intacto y se congelan nuevas asignaciones hasta reponer presupuesto o trasladar porcentaje.

### 4. Factura

- **Pantalla:** [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones)
- **Rol y acción:** **ordenador** en **Registrar factura**.
- **Qué comprobar:** sobre la asignación aprobada, registre una factura del mismo proveedor contratado con un CUFE válido y un monto dentro de lo asignado. El motor verifica la correspondencia del emisor, revisa el formato del CUFE en simulación (o ante la DIAN si hay verificación real autorizada) y comprueba que el acumulado facturado no exceda la asignación.

### 5. Recibido y pago proporcional

- **Pantallas:** [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones) y [/mesa](https://control-vivo.vercel.app/mesa)
- **Rol y acciones:** **receptor** en **Registrar recibido**; **aprobador** en **Girar pago**.
- **Qué comprobar:** quien solicitó o aprobó la asignación no puede registrar el recibido. Sin recibido, **Girar pago** queda bloqueado. Si registra una entrega parcial (cantidad recibida menor a la esperada), **Girar pago** habilita solo la proporción efectivamente recibida y retiene el resto, reflejado al instante en el tablero de `/mesa`.

### 6. La alerta cuando no cuadra

- **Pantallas:** [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), [/mesa/alertas](https://control-vivo.vercel.app/mesa/alertas), [/mesa](https://control-vivo.vercel.app/mesa) y [/mesa/espina](https://control-vivo.vercel.app/mesa/espina)
- **Rol y acciones:** **ordenador** en **Registrar factura** o **Apartar cupo**.
- **Qué comprobar:** intente volver a registrar la misma factura (mismo CUFE o misma combinación de emisor, número normalizado y tipo), registrar una factura por encima de lo asignado, o apartar cupo por encima del saldo disponible o con sobrecosto sobre el catálogo. Al confirmar el intento, el motor bloquea el gasto y guarda la decisión junto con sus alertas. Luego verifique tres cosas:
  1. En [/mesa/alertas](https://control-vivo.vercel.app/mesa/alertas), la alerta abierta con el motivo exacto del bloqueo.
  2. En [/mesa](https://control-vivo.vercel.app/mesa), que el saldo disponible no se descontó en el intento bloqueado.
  3. En [/mesa/espina](https://control-vivo.vercel.app/mesa/espina), la constancia del evento bloqueado y la verificación `✓ Cadena íntegra` sobre la huella encadenada desde el primer evento.

## Elementos «en curso» (no en vivo todavía)

Los siguientes frentes están en desarrollo en PRs abiertos o en preparación. Se listan de forma explícita como **en curso** para que el jurado distinga con precisión qué opera hoy en producción y qué entra tras su integración:

| Elemento | Alcance | Estado |
| --- | --- | --- |
| **Inicio de sesión con WhatsApp y Google** | Acceso ciudadano con código por WhatsApp y Google OAuth en `/entrar`, separado de las cuentas oficiales de la Mesa. | **en curso** |
| **Panel «Agente siempre activo» en la Mesa** | Panel en `/mesa` con la cadencia de la ronda programada, las últimas notas `agente.nota` y sus enlaces a alertas y cupos. | **en curso** |
| **Verificaciones de Croma invocadas por el agente** | Ejecución directa de consultas RUES y DIAN vía Croma desde las herramientas del agente. | **en curso** |
| **Facturas reales de SECOP II a través del motor** | Reproducción de facturas reales publicadas en SECOP II pasando por las reglas de facturación del motor. | **en curso** |

## Referencias de respaldo en el repositorio

- Matriz completa criterio por criterio con enlaces a archivos de código y pruebas: [docs/entrega/criterios.md](criterios.md).
- Contrato y pruebas del paquete abierto OCDS 1.1: [docs/datos-abiertos-ocds.md](../datos-abiertos-ocds.md).
- Arquitectura, guardas y límites del agente en WhatsApp: [docs/agente.md](../agente.md).
- Cifras, fecha de corte (`2026-12-12`) y fuentes del conjunto SECOP II: [apps/web/public/datos/sismo/meta.json](../../apps/web/public/datos/sismo/meta.json).
