/**
 * Registro aislado por turno (`turnoId = tokenReclamo`, jamás por destinatario)
 * que acumula los resultados de las herramientas ejecutadas en el turno activo
 * para que la guarda de salida del servidor verifique cada cifra citada.
 */
const resultadosPorTurno = new Map<string, unknown[]>();

export function abrirTurnoHerramientas(turnoId: string): void {
  resultadosPorTurno.set(turnoId, []);
}

export function registrarResultadoHerramienta(
  turnoId: string | undefined,
  resultado: unknown,
): void {
  if (!turnoId) return;
  const lista = resultadosPorTurno.get(turnoId);
  if (!lista) return;
  if (lista.length < 40) {
    lista.push(resultado);
  }
}

export function obtenerResultadosTurno(turnoId: string | undefined): unknown[] {
  if (!turnoId) return [];
  const lista = resultadosPorTurno.get(turnoId);
  return lista ? [...lista] : [];
}

export function cerrarTurnoHerramientas(
  turnoId: string | undefined,
): unknown[] {
  if (!turnoId) return [];
  const lista = resultadosPorTurno.get(turnoId) ?? [];
  resultadosPorTurno.delete(turnoId);
  return [...lista];
}

export function cantidadTurnosHerramientasActivos(): number {
  return resultadosPorTurno.size;
}
