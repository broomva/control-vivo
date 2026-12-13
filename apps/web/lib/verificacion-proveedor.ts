/** Filas anteriores al puerto conservan la etiqueta de demostración. */
export function etiquetaRues(verificacion: unknown): string {
  if (
    !verificacion ||
    typeof verificacion !== "object" ||
    !("resultadoRues" in verificacion) ||
    !verificacion.resultadoRues
  )
    return "Simulado";
  if (verificacion.resultadoRues === "no_encontrado")
    return "Sin matrícula en RUES";
  if (
    verificacion.resultadoRues === "encontrado" &&
    "verificadoEn" in verificacion &&
    typeof verificacion.verificadoEn === "string"
  ) {
    const fecha = new Date(verificacion.verificadoEn);
    if (Number.isFinite(fecha.getTime()))
      return `Verificado con RUES (vía Croma) · ${fecha.toLocaleString("es-CO", { timeZone: "America/Bogota" })} COT`;
  }
  return "RUES pendiente de verificación";
}
