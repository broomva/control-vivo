# Guía del jurado

En la [portada], pulse «Consultar por WhatsApp» y pregunte qué se contrató en Calima El Darién. Después pregunte «¿Y ya lo pagaron?». El agente consulta los datos de SECOP II y el servidor revisa la respuesta antes de enviarla. Si el borrador corregido sigue sin pasar la guarda, se usa una plantilla. [Prueba de conversación, guarda y respaldo](../../apps/agente/tests/whatsapp.test.ts).

Puede contrastar la respuesta sin cuenta. La [Vista ciudadana] permite buscar contratos y el [Atlas] muestra el flujo de financiación, facturación y pagos del corte. Para el recorrido de la [Mesa][tablero], inicie sesión con la cuenta de evaluación entregada aparte. Las acciones disponibles dependen del rol.

Si el tablero aún no tiene aportes, empiece en **Acciones** como coordinador con **Registrar actor** y **Comprometer presupuesto**. Así habrá cupo para recorrer la compra. Para ver un bloqueo, como ordenador intente facturar de nuevo la misma factura.

## Criterios de evaluación

Cada criterio se califica de 1 a 5. Los pesos corresponden a la [rúbrica del reto](https://hack.usecroma.com/retos/gasto-de-la-emergencia/md).

| Criterio y peso | Qué comprobar | Dónde verlo | Implementación y prueba |
| --- | --- | --- | --- |
| Impacto público · 30 % | Un precio unitario que supera el umbral de bloqueo en un artículo comparable impide apartar el dinero. Una factura duplicada se bloquea antes del pago. El saldo de cada rubro sigue visible. | [Tablero] para el saldo. En [Acciones], como ordenador, simule **Apartar cupo** o **Registrar factura**. | [Asignación] y [pruebas de precios]. [Facturas] y [pruebas de duplicados]. |
| Solución técnica · 25 % | Un aporte o retiro cambia el total. Cada rubro aplica su porcentaje al nuevo total. Si el retiro deja un exceso, el rubro conserva el gasto previo, muestra el faltante y congela nuevas asignaciones. | En [Acciones], como coordinador, simule **Retirar compromiso** sobre un aporte vigente. Compare el antes y el después. El [tablero] muestra los saldos confirmados. | [Cálculo del cupo], [aportes y retiros] y [prueba de congelación y recuperación][retiro probado]. |
| Innovación · 20 % | Dos solicitudes por el último peso disponible no pueden apartarlo dos veces. Un proveedor rechazado tampoco puede recibir una asignación. | En [Acciones], como ordenador, simule una asignación por encima del disponible. Revise la decisión y el faltante antes de confirmar. | [Asignación], [ejecutor] y [prueba de solicitudes simultáneas][concurrencia]. |
| Viabilidad · 15 % | Complementa el trámite en SECOP. La portada identifica las verificaciones de RUES y DIAN como simuladas. El coordinador puede trasladar porcentaje entre rubros en una acción con motivo. Quedan los valores anterior y nuevo. | En [Acciones], **Reasignar porcentaje**. En la [espina], revise quién confirmó el cambio y si la cadena sigue íntegra. | [Topes] y [pruebas de reasignación][historial de topes]. [Selector de fuentes] y [pruebas de verificación]. |
| Pitch · 10 % | Siga al proveedor desde su inscripción hasta la asignación aprobada. Registre la factura y una entrega parcial. El resultado del pago muestra cuánto se puede girar y cuánto se retiene. | En la [Mesa][Acciones], use coordinador u ordenador para inscribir, ordenador para apartar y facturar, aprobador para aprobar y girar, y receptor para el recibido. Contraste el resultado con [Alertas] y el [tablero]. | [Escenario completo](../../scripts/demo/escenario.ts), [prueba del recorrido](../../scripts/demo/escenario.test.ts) y [prueba de pago proporcional][pago parcial]. |

**Meta de impacto del reto.** «Porcentaje del gasto asociado a un proveedor validado, un rubro aprobado, una factura y un recibido». El cálculo requiere registros de la plataforma. No se infiere este porcentaje de los contratos publicados en SECOP II. [Lectura de la meta] y [prueba de la meta].

## Las seis piezas del reto

| Pieza | Qué hace el producto | Dónde verlo | Implementación y prueba |
| --- | --- | --- | --- |
| 1. Actores registrados | El coordinador registra el actor y su tipo. El compromiso identifica al actor, el monto y su soporte. Los permisos corresponden al rol del usuario. | [Entrada a la Mesa]. En [Acciones], **Registrar actor** y **Comprometer presupuesto**. | [Aportes y retiros], [roles por acción] y [pruebas de presupuesto]. |
| 2. Rubros y topes | El coordinador crea rubros y define el reparto. Un traslado respeta el piso protegido y el gasto ya usado. Se registra cada cambio efectivo con su motivo. | [Acciones], como coordinador, **Definir topes** y **Reasignar porcentaje**. Consulte la [espina] tras confirmar. | [Topes], [cadena de eventos] y [pruebas de presupuesto]. |
| 3. Proveedores validados | Un dígito de verificación inválido del NIT causa el rechazo de la inscripción. Validar el dígito no acredita el RUT. La inscripción revisa los beneficiarios declarados y la experiencia reportada. La matrícula solo se comprueba en una consulta real al RUES. En la verificación simulada no se evalúa. Admite altas tardías con máximo menor. Los antecedentes se consultan por fuente. | [Acciones], como coordinador, **Inscribir proveedor** y **Verificar proveedor por fuente**. El resultado indica si la consulta fue simulada. | [Proveedores], [reglas de inscripción], [pruebas de compras] y [pruebas de verificación]. |
| 4. Asignación con cupo | Solo se aparta dinero si cabe en el saldo vigente y dentro del máximo acumulado del proveedor. El bloqueo deja disponible el mismo saldo. | [Acciones], como ordenador, **Apartar cupo**. Compare el resultado con el **Cuadre en vivo** de esa pantalla. | [Asignación] y [prueba del último peso][último peso]. |
| 5. Factura y recibido | Una factura que excede lo contratado se bloquea. Quien solicitó o aprobó la compra no puede registrar el recibido. Una entrega parcial solo habilita el pago proporcional. | [Acciones], **Registrar factura**, **Registrar recibido** y **Girar pago** con sus respectivos roles. | [Facturas], [recibidos y pagos], [pruebas de compras] y [pruebas del recibido]. |
| 6. Balance permanente | El tablero recalcula lo disponible. El motor detecta excesos de facturación o asignación y diferencias entre las asignaciones y el saldo del rubro. Si un retiro deja gasto sin respaldo, se guarda una alerta. | En la Mesa, [tablero] para tope, usado y disponible y [Alertas] para las decisiones registradas. | [Lectura del tablero], [comprobación del cuadre] y [prueba con saldos desajustados][descuadre]. |

## Límites y próximos pasos

- **Proveedores.** La experiencia y los beneficiarios finales son declaraciones. Falta contrastarlas con evidencia independiente. La lista restrictiva interna es simulada. Un proveedor en revisión puede reservar cupo con alerta si cumple los demás límites. [Proveedores] · [Selector de fuentes].
- **Factura electrónica.** La simulación comprueba el formato del CUFE. El conector real puede contrastar emisor y total. Verificar que esté activo en una instalación requiere una operación autorizada y su comprobante. El selector del servidor y el resultado de cada acción determinan el origen efectivo. [Condiciones de verificación](../../packages/kernel/src/verificaciones/puerto.ts#L291) · [Facturas].
- **Alcance del control.** No hay giro bancario ni certificación del soporte aportado por el actor. El control de sobrecosto cubre artículos del catálogo con precios comparables. La lectura de cuadre identifica diferencias al consultarla. Queda pendiente convertir toda diferencia detectada por esa lectura en una alerta persistente. [Precios](../precios-de-referencia.md) · [Comprobación del cuadre].
- **Cobertura de los datos.** El Atlas contiene candidatos por coincidencia textual y usa el municipio de la entidad contratante. El censo y la pobreza describen condiciones de contexto. Medir daños o atribuir cada contrato al sismo exige más evidencia. Los nombres provienen directamente del contrato en SECOP II. [Fuentes y alcance](../fuentes-de-datos.md).

[portada]: https://control-vivo.vercel.app/#agente
[Vista ciudadana]: https://control-vivo.vercel.app/vista
[Atlas]: https://control-vivo.vercel.app/atlas
[entrada a la Mesa]: https://control-vivo.vercel.app/mesa
[Acciones]: https://control-vivo.vercel.app/mesa/acciones
[Alertas]: https://control-vivo.vercel.app/mesa/alertas
[tablero]: https://control-vivo.vercel.app/mesa
[espina]: https://control-vivo.vercel.app/mesa/espina
[Cálculo del cupo]: ../../packages/ontology/src/cupo.ts
[roles por acción]: ../../packages/ontology/src/acciones/presupuesto.ts
[reglas de inscripción]: ../../packages/ontology/src/verificaciones.ts
[Aportes y retiros]: ../../packages/kernel/src/handlers/presupuesto/compromisos.ts
[Topes]: ../../packages/kernel/src/handlers/presupuesto/topes.ts
[Asignación]: ../../packages/kernel/src/handlers/presupuesto/asignaciones.ts
[Proveedores]: ../../packages/kernel/src/handlers/compras/proveedores.ts
[Facturas]: ../../packages/kernel/src/handlers/compras/facturas.ts
[recibidos y pagos]: ../../packages/kernel/src/handlers/compras/entregas.ts
[ejecutor]: ../../packages/kernel/src/ejecutor.ts
[cadena de eventos]: ../../packages/kernel/src/espina.ts
[Selector de fuentes]: ../../packages/kernel/src/verificaciones/puerto.ts
[Lectura del tablero]: ../../packages/kernel/src/tablero.ts
[comprobación del cuadre]: ../../packages/kernel/src/lecturas/compras.ts
[Lectura de la meta]: ../../packages/kernel/src/lecturas/metrica.ts
[prueba de la meta]: ../../packages/kernel/src/lecturas/metrica.test.ts
[pruebas de presupuesto]: ../../packages/kernel/src/handlers/presupuesto/presupuesto.test.ts
[pruebas de compras]: ../../packages/kernel/src/handlers/compras/compras.test.ts
[pruebas de precios]: ../../packages/kernel/src/handlers/presupuesto/asignaciones.precios.test.ts
[pruebas de duplicados]: ../../packages/kernel/src/handlers/compras/facturas.trampas.test.ts
[pruebas del recibido]: ../../packages/kernel/src/handlers/compras/recibido.trampas.test.ts
[pruebas de verificación]: ../../packages/kernel/src/verificaciones/verificaciones.test.ts
[retiro probado]: ../../packages/kernel/src/handlers/presupuesto/presupuesto.test.ts#L225
[concurrencia]: ../../packages/kernel/src/handlers/presupuesto/presupuesto.test.ts#L209
[historial de topes]: ../../packages/kernel/src/handlers/presupuesto/presupuesto.test.ts#L302
[último peso]: ../../packages/kernel/src/handlers/presupuesto/presupuesto.test.ts#L181
[pago parcial]: ../../packages/kernel/src/handlers/compras/compras.test.ts#L509
[descuadre]: ../../packages/kernel/src/handlers/compras/compras.test.ts#L644
