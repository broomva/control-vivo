# Quién decide en una emergencia real y cómo encaja en Control Vivo

Aporte del carril de QA (Jc), 13 dic 2026. Responde la pregunta que hará el jurado: «¿quién usaría esto en la vida real?». Solo incluye lo verificado contra el texto de la ley y contra el código de `main`.

## 1. Lo que dice la Ley 1523 de 2012

Texto verificado el 13 dic 2026 en Función Pública: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=47141

- **Rubros y prioridades.** La ley no fija una lista de rubros ni su orden. Hay dos piezas:
  - el **plan de acción específico** para la recuperación (art. 61);
  - en el Fondo Nacional, la **junta directiva** indica «la destinación de los recursos y el orden de prioridades» (art. 52, num. 3) y distribuye los recursos entre subcuentas según las prioridades (art. 50).
- **Calamidad pública.** La declaran los gobernadores y los alcaldes, con concepto favorable del consejo departamental, distrital o municipal (art. 57).
- **Desastre.** Lo declara el Presidente por decreto, «previa recomendación del Consejo Nacional» (art. 56). El texto lo clasifica como nacional, regional, departamental, distrital o municipal (aunque la numeración del artículo solo desarrolla nacional, departamental, y distrital o municipal).
- **Plan de acción específico (art. 61).** Parte de una situación ya declarada y distingue quién lo elabora:
  - la UNGRD, en lo nacional;
  - las gobernaciones y las alcaldías, en lo territorial;
  - en una calamidad pública territorial, el consejo departamental, distrital o municipal respectivo lo elabora y coordina en su ejecución.
- **El alcalde** es el «responsable directo» de la gestión del riesgo en su municipio (art. 14).
- **Los consejos territoriales** los preside el gobernador o el alcalde, con un coordinador designado por él (arts. 28 y 29). Ese coordinador es una persona: es el rol coordinador en la vida real.
- **Contratación (art. 66).** No cubre todos los contratos: aplica a los que celebra la fiduciaria del Fondo, a los de entidades ejecutoras que reciben recursos del Fondo y a los de entidades territoriales y sus fondos, relacionados directamente con la respuesta, la rehabilitación y la reconstrucción de las zonas declaradas. Esos contratos siguen las formalidades de la contratación entre particulares, con el régimen especial del art. 13 de la Ley 1150 de 2007, y pueden tener cláusulas excepcionales. Los de empréstito tienen otro régimen (art. 67), y los territoriales quedan bajo el control fiscal de la urgencia manifiesta. Por eso el reto pide un control **previo**: en esos contratos no hay el trámite de selección pública ordinario.
- **Servicios de respuesta (art. 4, num. 24).** La ley lista, entre otros, salud y saneamiento básico, albergues y alimentación, y servicios públicos. El orden entre ellos lo fija el plan o la junta, no la ley.

**Recibido y supervisión (Ley 1474 de 2011, arts. 83 y 84; verificado en https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=43292).** Las entidades deben vigilar la ejecución de cada contrato con un supervisor o un interventor. La ley no describe un procedimiento de recibo, pero hace falta gravísima «certificar como recibida a satisfacción» una obra que no se ejecutó a cabalidad (art. 84, par. 1). Por eso quien certifica el recibido tiene responsabilidad personal.

No se revisaron los decretos reglamentarios ni los manuales de la UNGRD.

## 2. Equivalencia con Control Vivo

Roles verificados en `packages/ontology/src/acciones/` (`main`, `5c25cb6`).

| Vida real | Control Vivo |
|---|---|
| Declaratoria de calamidad o desastre | Espacio de trabajo |
| Coordinador designado del consejo, la UNGRD o la junta del Fondo | Rol `coordinador`: el único que crea rubros (`rubro.crear`), define topes (`topes.definir`) y registra actores (`actor.registrar`) |
| Plan de acción y orden de prioridades | Rubros con tope, urgencia y piso protegido |
| Cambios al plan de acción | `topes.reasignar` (coordinador o aprobador), con su motivo en la espina |
| Estado, cooperantes como el PNUD, ONG y privados | Actores que comprometen presupuesto (`presupuesto.comprometer`: coordinador u ordenador) |
| Supervisor o interventor, que certifica el recibido | Rol `receptor`: el único que registra el recibido (`recibido.registrar`), que habilita el giro |
| Quien autoriza el pago en la entidad (en la vida real, el «ordenador del gasto») | Rol `aprobador`: el único que gira (`pago.girar`). Ojo: en Control Vivo el rol `ordenador` es quien **solicita** la compra, no quien autoriza el pago |

El agente (`service_agent`) puede inscribir proveedores y registrar facturas, pero no crea rubros, no mueve topes, no compromete presupuesto, no firma recibidos y no gira pagos.

## 3. Para el pitch

> «La ley no fija los rubros: las prioridades las fijan el plan de acción y la junta del Fondo. Control Vivo convierte esas prioridades en topes y hace que todos gasten contra ellos: el Estado, los cooperantes y los privados.»

- En la demo, las urgencias de los rubros semilla son **un plan de ejemplo**, no una norma.
- **Ideas para más adelante:**
  - que el motivo de `topes.definir` cite el plan de acción o la declaratoria;
  - varios territorios en una misma emergencia (el reto habla de 16 departamentos).
