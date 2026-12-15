/** Solo campos numéricos conocidos. El HMAC truncado permite agrupar sin
 * publicar en los logs el identificador completo usado para autorizar roles. */
function usuario(hash: string) {
  return /^[a-f0-9]{64}$/.test(hash) ? hash.slice(0, 16) : undefined;
}
export function consumoModelo(hash: string, dato: unknown) {
  if (
    !usuario(hash) ||
    !dato ||
    typeof dato !== "object" ||
    !("kind" in dato) ||
    dato.kind !== "model" ||
    !("usage" in dato) ||
    !dato.usage ||
    typeof dato.usage !== "object"
  )
    return;
  const uso = dato.usage as Record<string, unknown>;
  const contador = (n: unknown) =>
    typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
  const costo = uso.costUsd;
  return {
    usuario: usuario(hash),
    entrada: contador(uso.inputTokens),
    salida: contador(uso.outputTokens),
    cacheLectura: contador(uso.cacheReadTokens),
    cacheEscritura: contador(uso.cacheWriteTokens),
    usd:
      typeof costo === "number" && Number.isFinite(costo) && costo >= 0
        ? costo
        : null,
  };
}

export function estadoPresupuesto(
  hash: string,
  datos: Record<string, unknown>,
) {
  if (
    !usuario(hash) ||
    datos.duplicado !== false ||
    datos.permitidoPorCuota !== true
  )
    return;
  const reserva = datos.presupuestoModeloDisponible === true ? 1 : 0;
  function nivel(antes: unknown, tope: unknown) {
    if (
      typeof antes !== "number" ||
      typeof tope !== "number" ||
      !Number.isSafeInteger(antes) ||
      !Number.isSafeInteger(tope) ||
      antes < 0 ||
      tope < 0
    )
      return;
    const usados = antes + reserva;
    return {
      usados,
      tope,
      estado:
        usados >= tope
          ? "agotado"
          : usados * 5 >= tope * 4
            ? "aviso"
            : "normal",
    };
  }
  const persona = nivel(
    datos.llamadasModeloUsuarioHoy,
    datos.topeModeloUsuarioDiario,
  );
  const espacio = nivel(datos.llamadasModeloHoy, datos.topeModeloDiario);
  if (!persona || !espacio) return;
  return { usuario: usuario(hash), persona, espacio, reserva };
}
