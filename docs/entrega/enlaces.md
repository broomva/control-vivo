# Entrega para el jurado: enlaces y recorrido guiado

<!-- Fuente: README.md (reto Reconstrucción, planteado por el PNUD y SIGOB) y docs/entrega/criterios.md (pesos de la rúbrica oficial: Impacto público 30 %, Solución técnica 25 %, Innovación 20 %, Viabilidad 15 %, Pitch 10 %; escala de 1 a 5; seis piezas oficiales del reto). -->
<!-- Fuente: apps/web/public/datos/sismo/meta.json (corteDatos: 2026-12-12, contratos: 979, entidades: 123, entidadesNit: 109, municipios: 74, proveedoresJuridicos: 143, valorCop: 237978857557, facturadoCop: 27443916214, pagadoCop: 20177191226). -->
<!-- Fuente: apps/web/components/landing/relato.tsx (constante WHATSAPP: https://wa.me/12053515343?text=Hola%2C%20quisiera%20consultar%20el%20gasto%20de%20la%20emergencia). -->
<!-- Fuente: apps/web/app/entrar/page.tsx (ingreso ciudadano con código por WhatsApp y Google que redirige a /vista, separado del acceso con correo y contraseña para la Mesa). -->
<!-- Fuente: apps/web/app/mesa/acciones/page.tsx y packages/kernel/src/handlers/ (Acciones filtra por sesion.usuario.rol; la cuenta de evaluación es de solo lectura y las escrituras devuelven 403). -->
<!-- Fuente: docs/datos-abiertos-ocds.md (descarga GET /api/publico/ocds, archivo control-vivo-secop-ocds.json, OCDS 1.1 validado contra esquemas 1.1.5, prefijo ocds-provisional-). -->
<!-- Fuente: packages/ontology/src/cupo.ts (BPS_TOTAL = 10 000, fórmula tope = floor(total × bps / 10 000), usado = apartada + contratada + pagada, disponible y sinRespaldo). -->
<!-- Fuente: packages/ontology/src/precios.ts (TOLERANCIA_SOBRE_P75_BPS = 1 000 para revisión, MULTIPLO_SOBRECOSTO_BPS = 20 000 para bloqueo por sobrecosto en artículos comparables). -->
<!-- Fuente: packages/ontology/src/verificaciones.ts (dígito de verificación módulo 11 de la DIAN, empresa menor a 12 meses, lista restrictiva simulada). -->
<!-- Fuente: packages/kernel/src/handlers/compras/entregas.ts (pago proporcional devuelve retenidoCop en el resultado de la acción Girar pago). -->

Esta misma guía está publicada en una sola página web en [control-vivo.vercel.app/entrega](https://control-vivo.vercel.app/entrega).

**Control Vivo** es la propuesta del equipo J&C para el [reto Reconstrucción, planteado por el PNUD y SIGOB](https://hack.usecroma.com/retos/gasto-de-la-emergencia). Su núcleo responde a los dos puntos que más pesan en la evaluación: el **cupo dinámico por rubro** cuando entra o sale presupuesto, y las **alertas y bloqueos previos** sobre proveedores, precios de referencia, facturas y recibidos antes de girar un peso.

**Criterios oficiales del reto** (calificación de 1 a 5; fuente: [criterios.md](criterios.md)): **Impacto público 30 %**, **Solución técnica 25 %**, **Innovación 20 %**, **Viabilidad 15 %** y **Pitch 10 %**.

## Tabla de enlaces para el jurado

Las duraciones por fila (`30 s` sugeridos) son orientativas.

| Destino | Enlace | Qué mirar (30 s sugeridos) | Criterio que cubre | Estado |
| --- | --- | --- | --- | --- |
| **Portada** | [control-vivo.vercel.app](https://control-vivo.vercel.app) | Recorra las escenas: cifras reales del corte SECOP II al `2026-12-12` (`979` contratos en `74` municipios), la regla visual del cupo dinámico (`Tope = fondo vigente × porcentaje del rubro`), la marca explícita de verificaciones DIAN y RUES simuladas y el botón de WhatsApp. | Pitch (10 %), Viabilidad (15 %), Impacto público (30 %) | En vivo |
| **Vista Ciudadana** | [control-vivo.vercel.app/vista](https://control-vivo.vercel.app/vista) | Sin iniciar sesión, busque «Calima» o cualquier municipio, entidad, proveedor o número de contrato. Compare lo contratado, facturado y pagado, y abra el expediente oficial en SECOP II. | Impacto público (30 %), Viabilidad (15 %) | En vivo |
| **Atlas de datos** | [control-vivo.vercel.app/atlas](https://control-vivo.vercel.app/atlas) | En **Flujo**, seleccione una fuente de financiación para seguir los recursos públicos del corte (`$ 237.978.857.557` contratados, `$ 27.443.916.214` facturados y `$ 20.177.191.226` pagados según SECOP II). Cambie a **Territorio** y **Proveedores** para explorar los `74` municipios y `143` proveedores jurídicos. | Impacto público (30 %), Solución técnica (25 %) | En vivo |
| **Ingreso ciudadano (WhatsApp y Google)** | [control-vivo.vercel.app/entrar](https://control-vivo.vercel.app/entrar) | Compruebe el ingreso ciudadano con código por WhatsApp o con cuenta de Google, que redirige a `/vista` y permanece separado de las cuentas oficiales de la Mesa de Control. | Viabilidad (15 %), Innovación (20 %) | En vivo |
| **Mesa de Control** | [control-vivo.vercel.app/mesa](https://control-vivo.vercel.app/mesa) vía [/entrar](https://control-vivo.vercel.app/entrar) (cuenta de evaluación de **solo lectura**, entregada por separado) | Con la cuenta de evaluación de solo lectura, consulte todas las vistas de la Mesa: tablero de saldos, flujo del fondo y grafo de actores (`/mesa`), alertas abiertas (`/mesa/alertas`), vistas internas del Atlas (`/mesa/atlas`) y la cadena de eventos verificada con `✓ Cadena íntegra` (`/mesa/espina`). Las acciones de escritura requieren cuentas separadas por rol, entregadas bajo solicitud. | Impacto público (30 %), Solución técnica (25 %), Innovación (20 %) | En vivo |
| **API abierta OCDS 1.1** | [control-vivo.vercel.app/api/publico/ocds](https://control-vivo.vercel.app/api/publico/ocds) | Descargue `control-vivo-secop-ocds.json` sin sesión: una entrega (*release*) por contrato del corte SECOP II, validada en pruebas sin red contra los esquemas oficiales OCDS 1.1.5 (prefijo provisional `ocds-provisional-`; detalles en [datos-abiertos-ocds.md](../datos-abiertos-ocds.md)). | Viabilidad (15 %), Solución técnica (25 %) | En vivo |
| **Agente por WhatsApp** | [Consultar por WhatsApp](https://wa.me/12053515343?text=Hola%2C%20quisiera%20consultar%20el%20gasto%20de%20la%20emergencia) | Pregunte «¿Qué han contratado en Calima El Darién por el temblor?» y luego «¿Y ya lo pagaron?». Verifique que conserva el contexto sobre SECOP II y que la guarda de salida en el servidor controla cifras y enlaces antes de responder (con plantilla de respaldo si no pasa). | Innovación (20 %), Pitch (10 %), Impacto público (30 %) | En vivo |
| **Repositorio público** | [github.com/broomva/control-vivo](https://github.com/broomva/control-vivo) | Revise la regla pura del cupo ([cupo.ts](../../packages/ontology/src/cupo.ts)), los umbrales de precios ([precios.ts](../../packages/ontology/src/precios.ts)), las reglas de compras y facturas ([handlers/compras](../../packages/kernel/src/handlers/compras)), la cadena de eventos ([espina.ts](../../packages/kernel/src/espina.ts)) y la matriz de pruebas por criterio ([criterios.md](criterios.md)). | Solución técnica (25 %), Innovación (20 %), Viabilidad (15 %) | En vivo |

## Recorrido guiado (5 min sugeridos): seis pasos del recorrido

Este recorrido de seis pasos (duración sugerida: `5 min`) muestra primero la **ruta de solo lectura** que cualquier jurado puede seguir de inmediato con la cuenta de evaluación entregada por separado, y señala en cada paso qué **cuenta de rol separada** se necesita para ejecutar escrituras en vivo.

### Qué permite la cuenta de evaluación y cómo probar escrituras

- **Cuenta de evaluación (solo lectura, entregada por separado en `/entrar`):** permite leer todas las pantallas de la Mesa: [/mesa](https://control-vivo.vercel.app/mesa) (saldos por rubro, flujo del fondo y grafo de actores), [/mesa/alertas](https://control-vivo.vercel.app/mesa/alertas), [/mesa/atlas](https://control-vivo.vercel.app/mesa/atlas) y [/mesa/espina](https://control-vivo.vercel.app/mesa/espina). En [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones) la pantalla filtra por `sesion.usuario.rol` y el motor devuelve `403` ante cualquier escritura porque exige separación de funciones.
- **Acciones de escritura (comprometer, asignar, facturar, recibir y pagar):** requieren las cuentas separadas por rol (`coordinador`, `ordenador`, `aprobador` y `receptor`), que el equipo entrega por separado bajo solicitud. Todas esas acciones ofrecen **Simular** (ejecuta las reglas y revierte la transacción sin guardar) antes de **Confirmar**.

### Paso 1. Proveedor validado

- **Ruta de solo lectura (cuenta de evaluación):** abra [/mesa](https://control-vivo.vercel.app/mesa) (sección **Actores y recorrido del dinero**) y [/mesa/atlas](https://control-vivo.vercel.app/mesa/atlas) (vista **Ontología**) para inspeccionar los actores y proveedores registrados, y [/mesa/alertas](https://control-vivo.vercel.app/mesa/alertas) junto con [/mesa/espina](https://control-vivo.vercel.app/mesa/espina) para ver los eventos `proveedor.inscribir` y `proveedor.verificar` con su origen declarado (simulado o real).
- **Prueba de escritura (requiere cuentas por rol bajo solicitud):** en [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), como **coordinador** u **ordenador**, ejecute **Inscribir proveedor** y **Verificar proveedor por fuente**; como **aprobador**, **Resolver revisión del proveedor**. El motor rechaza un dígito de verificación inválido del NIT (módulo 11 de la DIAN, sin que esto acredite el RUT) o una coincidencia en lista restrictiva simulada, y deja en revisión la falta de experiencia (menor a 12 meses o sin contratos previos) o de beneficiarios finales declarados.

### Paso 2. Rubro con tope

- **Ruta de solo lectura (cuenta de evaluación):** abra [/mesa](https://control-vivo.vercel.app/mesa) para ver el tope vigente, lo usado, lo disponible y el eventual faltante *sin respaldo* de cada rubro, y [/mesa/espina](https://control-vivo.vercel.app/mesa/espina) para revisar los eventos `rubro.crear`, `rubro.definir_topes` y `rubro.reasignar_porcentaje` con el motivo y el autor registrados.
- **Prueba de escritura (requiere cuenta `coordinador` bajo solicitud):** en [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), ejecute **Registrar actor**, **Comprometer presupuesto**, **Crear rubro**, **Definir topes** (los puntos básicos suman `10 000`, equivalente a `100 %`) y **Reasignar porcentaje** (exige motivo y protege el piso y lo ya usado).

### Paso 3. Asignación respetando el cupo dinámico

- **Ruta de solo lectura (cuenta de evaluación):** en [/mesa](https://control-vivo.vercel.app/mesa) (panel **Flujo del fondo de la Mesa** y **Explorar cupos y bloqueos**) y [/mesa/atlas](https://control-vivo.vercel.app/mesa/atlas) (vista **Fondo**), compruebe cómo el tope de cada rubro se calcula al peso entero (`floor(total × bps / 10 000)`) y cómo un retiro que deja exceso congela nuevas asignaciones sin borrar lo ya contratado. En [/mesa/espina](https://control-vivo.vercel.app/mesa/espina) confirme la separación de usuarios entre `asignacion.apartar` y `asignacion.aprobar`.
- **Prueba de escritura (requiere cuentas `ordenador`, `aprobador` y `coordinador` bajo solicitud):** en [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), como **ordenador**, simule y confirme **Apartar cupo**; como **aprobador** distinto, **Aprobar asignación**; luego, como **coordinador**, simule **Retirar compromiso** sobre un aporte vigente para ver el recálculo inmediato del cupo y el estado *sin respaldo*.

### Paso 4. Factura

- **Ruta de solo lectura (cuenta de evaluación):** en [/mesa/espina](https://control-vivo.vercel.app/mesa/espina) filtre o recorra los eventos `factura.registrar` para verificar la secuencia aprobada o bloqueada y su huella criptográfica, y en [/mesa](https://control-vivo.vercel.app/mesa) contraste los contratos y montos facturados del corte.
- **Prueba de escritura (requiere cuenta `ordenador` bajo solicitud):** en [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), ejecute **Registrar factura** sobre una asignación aprobada. El motor exige que el emisor coincida con el proveedor contratado, revisa el formato del CUFE en modo simulado (o ante la DIAN si hay verificación real autorizada), comprueba unicidad y valida que el acumulado facturado no supere lo asignado.

### Paso 5. Recibido y pago proporcional

- **Ruta de solo lectura (cuenta de evaluación):** en [/mesa/espina](https://control-vivo.vercel.app/mesa/espina) verifique que quien registra `recibido.registrar` es distinto de quien solicitó y aprobó la asignación, y revise los eventos `pago.registrar`. En [/mesa](https://control-vivo.vercel.app/mesa) consulte el grafo **Actores y recorrido del dinero** para ver recibidos y pagos registrados.
- **Prueba de escritura (requiere cuentas `receptor` y `aprobador` bajo solicitud):** en [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), como **receptor** distinto de solicitante y aprobador, ejecute **Registrar recibido** con una entrega parcial (recibido menor a lo esperado); luego, como **aprobador**, ejecute **Girar pago**. Sin recibido, el pago queda bloqueado. Ningún tablero muestra el saldo retenido: el monto retenido se inspecciona directamente en el resultado de la acción **Girar pago**, en el campo `retenidoCop` (verificado también en [entregas.ts](../../packages/kernel/src/handlers/compras/entregas.ts) y [compras.test.ts](../../packages/kernel/src/handlers/compras/compras.test.ts)).

### Paso 6. La alerta cuando no cuadra

- **Ruta de solo lectura (cuenta de evaluación):** abra [/mesa/alertas](https://control-vivo.vercel.app/mesa/alertas) para revisar las alertas abiertas agrupadas por origen con el motivo exacto de cada bloqueo o revisión; vuelva a [/mesa](https://control-vivo.vercel.app/mesa) para comprobar que los saldos vigentes no se descuentan en intentos bloqueados; y abra [/mesa/espina](https://control-vivo.vercel.app/mesa/espina) para confirmar el evento bloqueado y la marca `✓ Cadena íntegra` sobre la cadena de eventos.
- **Prueba de escritura (requiere cuenta `ordenador` bajo solicitud):** en [/mesa/acciones](https://control-vivo.vercel.app/mesa/acciones), intente repetir **Registrar factura** con el mismo CUFE (o misma combinación de emisor, número normalizado y tipo), registrar una factura por encima de lo asignado, o ejecutar **Apartar cupo** por encima del disponible o al **superar el umbral de bloqueo de un artículo comparable** (`packages/ontology/src/precios.ts` distingue revisión sobre `p75 + 10 %` frente a bloqueo por sobrecosto al superar `2×` la mediana). Al confirmar el intento, el motor bloquea el gasto y guarda la alerta en `/mesa/alertas` y la constancia en `/mesa/espina`.

### Correspondencia con las seis piezas oficiales del reto

Los seis pasos del recorrido anterior siguen el orden operativo de una compra; su correspondencia con las **seis piezas oficiales del reto** definidas en [docs/entrega/criterios.md](criterios.md#las-seis-piezas-del-reto) (líneas 24 a 31) es:

| Pieza oficial (`criterios.md`) | Paso del recorrido que la cubre |
| --- | --- |
| 1. Actores registrados | Paso 2 (y acceso previo en `/mesa` y `/mesa/acciones`) |
| 2. Rubros y topes | Paso 2 |
| 3. Proveedores validados | Paso 1 |
| 4. Asignación con cupo | Paso 3 (y bloqueo de cupo o sobrecosto en el Paso 6) |
| 5. Factura y recibido | Pasos 4 y 5 (y bloqueo de factura en el Paso 6) |
| 6. Balance permanente | Pasos 2, 3 y 6 (`/mesa`, `/mesa/alertas` y `/mesa/espina`) |

## Elementos «en curso» (no en vivo todavía)

El acceso ciudadano con código por WhatsApp y Google ya está en vivo en `/entrar` (incluido en la tabla superior). Los siguientes frentes permanecen en desarrollo en PRs abiertos o en integración y se mantienen marcados como **en curso** hasta su fusión:

| Elemento | Alcance | Estado |
| --- | --- | --- |
| **Panel «Agente siempre activo» en la Mesa** | Panel en `/mesa` con la cadencia de la ronda programada, las últimas notas `agente.nota` y sus enlaces a alertas y cupos. | **en curso** |
| **Verificaciones de Croma invocadas por el agente** | Ejecución directa de consultas RUES y DIAN vía Croma desde las herramientas del agente. | **en curso** |
| **Facturas reales de SECOP II a través del motor** | Reproducción de facturas reales publicadas en SECOP II pasando por las reglas de facturación del motor. | **en curso** |

## Referencias de respaldo en el repositorio

- Matriz completa criterio por criterio y las seis piezas oficiales con enlaces a pruebas: [docs/entrega/criterios.md](criterios.md).
- Contrato y pruebas del paquete abierto OCDS 1.1: [docs/datos-abiertos-ocds.md](../datos-abiertos-ocds.md).
- Arquitectura, guardas y límites del agente en WhatsApp: [docs/agente.md](../agente.md).
- Cifras, fecha de corte (`2026-12-12`) y fuentes del conjunto SECOP II: [apps/web/public/datos/sismo/meta.json](../../apps/web/public/datos/sismo/meta.json).
