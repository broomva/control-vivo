// Solo vocabulario público del dominio: las palabras adyacentes y las claves
// desconocidas pueden ser nombres, credenciales o contenido de la persona.
const vocabulario = new Set(
  "hay son total otros de del el la los las en por se al un una tiene con y es fue hasta suma suman unos muestra muestro valor monto contratado contratados contrato contratos proveedores entidades habitante habitantes hogares viviendas personas pagado pagados facturado facturados pesos cop millones millón mil billones billón porcentaje ciento avance magnitud sismo corte firmado firmados agosto población municipio".split(
    " ",
  ),
);
export const clavesPublicas = new Set(
  "data output content value type text outputRef ok status datos error seccion corteDatos totalCoincidencias mostrados valorTotalCoincidenciasCop facturadoTotalCoincidenciasCop pagadoTotalCoincidenciasCop contratos municipios proveedores reglas enlaces soloSecop secop espacio rotulo nota filtros tablero resumen alertas pendientes asignaciones facturas acciones total enlaceMesa enlaceAtlas proveedoresSecop proveedoresPlataforma totalAlertasOperativas cotaSuperiorAlertasOperativas totalConfiable devueltas truncado resumenPorReglaParcial filtroNivel nivelConfirmadoPorServidor notaConteo resumenPorReglaDeLasDevueltas ultimaNotaAgente".split(
    " ",
  ),
);
const secciones = new Set([
  "municipios",
  "contratos",
  "proveedores",
  "reglas",
  "resumen",
]);

export function describirCita(texto: string, inicio: number, cita: string) {
  const palabras = (fragmento: string) =>
    fragmento.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
  const numero = /\d+(?:[.,;/:\- ]\d+)*(?:\s*%)?/u.exec(cita);
  const forma = numero?.[0].replace(/\d/g, "d").replace(/\s+/g, " ") ?? "";
  const inicioNumero = inicio + (numero?.index ?? 0);
  return {
    forma,
    antes: palabras(texto.slice(0, inicioNumero))
      .slice(-2)
      .filter((p) => vocabulario.has(p)),
    despues: palabras(
      texto.slice(inicioNumero + (numero?.[0].length ?? cita.length)),
    )
      .slice(0, 2)
      .filter((p) => vocabulario.has(p)),
  };
}

export function describirResultados(resultados: readonly unknown[]) {
  return resultados.map((r) => {
    const obj =
      r && typeof r === "object" && !Array.isArray(r)
        ? (r as Record<string, unknown>)
        : {};
    const datos = obj.datos as Record<string, unknown> | null;
    const seccion = obj.seccion ?? datos?.seccion;
    return {
      claves: [
        ...new Set(
          Object.keys(obj).map((k) => (clavesPublicas.has(k) ? k : "otra")),
        ),
      ],
      seccion:
        typeof seccion === "string" && secciones.has(seccion) ? seccion : null,
    };
  });
}
