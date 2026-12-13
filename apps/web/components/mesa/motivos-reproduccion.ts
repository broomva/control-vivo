// Sin "use client": el componente de servidor `alertas.tsx` lee este mapa.
// Importado desde un módulo "use client", el servidor recibe una referencia
// de cliente y `.get` deja de existir (500 en /mesa/alertas).
// La inscripción se reconstruye con el corte. Un dato ausente en ese corte
// no permite afirmar que la empresa omitió declararlo o carece de experiencia.
export const MOTIVOS_REPRODUCCION = new Map([
  [
    "PROVEEDOR_ACTIVIDAD_AJENA",
    "La regla no encontró afinidad entre la actividad registrada y el rubro estimado.",
  ],
  [
    "PROVEEDOR_EN_REVISION",
    "El motor apartó el cupo mientras se verifica el registro del proveedor.",
  ],
  [
    "PROVEEDOR_SOBRE_MAXIMO",
    "La asignación superaría el tope acumulado por proveedor de la simulación.",
  ],
  [
    "SIN_BENEFICIARIOS_FINALES",
    "El corte público no identifica a los beneficiarios finales.",
  ],
  [
    "SIN_EXPERIENCIA",
    "En el corte no hay contratos anteriores de este proveedor al momento de su inscripción.",
  ],
  [
    "EMPRESA_RECIENTE",
    "La matrícula usada en la simulación tenía menos de un año al ejecutar el control.",
  ],
]);
