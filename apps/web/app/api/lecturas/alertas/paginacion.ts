export interface ResumenPaginacionAlertas {
  limite: number;
  total: number;
  devueltas: number;
  truncado: boolean;
}

/**
 * Separa el total real de alertas que cumplen los filtros del tamaño de la
 * página devuelta y calcula si el resultado quedó truncado por `limite`.
 */
export function resumirPaginacionAlertas(
  total: number,
  devueltas: number,
  limite: number,
): ResumenPaginacionAlertas {
  const totalReal = Math.max(0, total);
  const cantidadDevuelta = Math.max(0, devueltas);
  return {
    limite,
    total: totalReal,
    devueltas: cantidadDevuelta,
    truncado: totalReal > cantidadDevuelta,
  };
}
