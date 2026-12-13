# Quién decide en una emergencia real y cómo encaja en Control Vivo

Aporte del carril de QA (Jc), 13 dic 2026. Responde la pregunta que hará el jurado: «¿quién usaría esto en la vida real?». Solo incluye lo verificado contra el texto de la ley y contra el código de `main`.

## 1. Lo que dice la Ley 1523 de 2012

Texto verificado en Función Pública: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=47141

- **Rubros y prioridades.** La ley **no** los fija. Los fija el **plan de acción específico** de quien declara la emergencia (art. 61).
- **Calamidad pública.** La declaran los gobernadores y los alcaldes, «previo concepto favorable del Consejo Departamental, Distrital o Municipal» (art. 57).
- **Desastre.** Lo declara el Presidente por decreto, «previa recomendación del Consejo Nacional» (art. 56), y lo clasifica como nacional, departamental o municipal.
- **Plan de acción específico (art. 61).**
  - En lo nacional lo elabora la UNGRD.
  - En lo territorial, las gobernaciones y las alcaldías.
  - En una calamidad territorial lo «elabora y coordina en su ejecución» el consejo respectivo.
  - El Consejo Nacional aprueba los planes de recuperación después de un desastre (art. 17.6).
- **El alcalde** es el «responsable directo» de la gestión del riesgo en su municipio (art. 14).
- **Los consejos territoriales** los preside el gobernador o el alcalde, con «un coordinador designado por el gobernador o alcalde» (arts. 28 y 29). Ese coordinador es una persona: es el rol coordinador en la vida real.
- **Los fondos territoriales** tienen «autonomía técnica y financiera» (art. 54).
- **La contratación** en un desastre o una calamidad se rige por las normas del derecho privado (art. 66). Por eso el reto pide control **previo**: el trámite ordinario de selección no aplica.
- **Rubros nombrados en la ley:** solo «albergues y alimentación, servicios públicos», como servicios de respuesta (art. 4). El orden entre agua, alimentación, salud y alojamiento lo pone el plan de acción, no la ley.

No se revisaron los decretos reglamentarios ni los manuales de la UNGRD.

## 2. Equivalencia con Control Vivo

Roles verificados en `packages/ontology/src/acciones/` (`main`, `5c25cb6`).

| Vida real | Control Vivo |
|---|---|
| Declaratoria de calamidad o desastre | Espacio de trabajo |
| Coordinador designado del consejo, o la UNGRD | Rol `coordinador`: el único que crea rubros (`rubro.crear`), define topes (`topes.definir`) y registra actores (`actor.registrar`) |
| Plan de acción específico | Rubros con tope, urgencia y piso protegido |
| Cambios al plan de acción | `topes.reasignar` (coordinador o aprobador), con su motivo en la espina |
| Estado, cooperantes como el PNUD, ONG y privados | Actores que comprometen presupuesto (`presupuesto.comprometer`: coordinador u ordenador) |
| Supervisor o interventor, que firma el recibido | Rol `receptor`: el único que registra el recibido (`recibido.registrar`), que habilita el giro |
| Quien autoriza el pago en la entidad (en la vida real, el «ordenador del gasto») | Rol `aprobador`: el único que gira (`pago.girar`). Ojo: en Control Vivo el rol `ordenador` es quien **solicita** la compra, no quien autoriza el pago |

El agente (`service_agent`) puede inscribir proveedores y registrar facturas, pero no crea rubros, no mueve topes, no compromete presupuesto, no firma recibidos y no gira pagos.

## 3. Para el pitch

> «La ley no fija los rubros: los fija el plan de acción de quien declara la emergencia. Control Vivo convierte ese plan en topes y hace que todos gasten contra él: el Estado, los cooperantes y los privados.»

- En la demo, las urgencias de los rubros semilla son **un plan de ejemplo**, no una norma.
- **Ideas para más adelante:**
  - que el motivo de `topes.definir` cite el plan de acción o la declaratoria;
  - varios territorios en una misma emergencia (el reto habla de 16 departamentos).
