import {
  CONJUNTO_CLAVES_VACIO,
  type ConjuntoClavesServidor,
  extraerClavesDeLecturaPublica,
  type ParEnlace,
} from "./enlaces";

/**
 * M2: un objeto aislado `TurnoAgente` por turno (indexado por su `turnoId`
 * único, nunca por `destinatarioHash`). Dos turnos concurrentes del mismo
 * remitente tienen objetos independientes y jamás mezclan sus lecturas ni
 * sus enlaces ofrecidos.
 */
export class TurnoAgente {
  readonly turnoId: string;
  private readonly rubros = new Set<string>();
  private readonly aportantes = new Set<string>();
  private readonly estados = new Set<string>();
  private readonly vistasSugeridas: ParEnlace[] = [];

  constructor(turnoId: string) {
    this.turnoId = turnoId;
  }

  /** Registra una vista estática decidida por código según la herramienta ejecutada. */
  registrarVista(par: ParEnlace): void {
    const existe = this.vistasSugeridas.some(
      (v) => v.kind === par.kind && v.key === par.key,
    );
    if (!existe) {
      this.vistasSugeridas.push(par);
    }
  }

  /**
   * Registra claves válidas (`rubros`, `aportantes`, `estados`) extraídas
   * exclusivamente del cuerpo JSON devuelto por el servidor. Nunca acepta
   * argumentos ni texto generado por el modelo.
   */
  registrarLecturaPublica(datosServidor: unknown, vistaAtlas: ParEnlace): void {
    const extraidas = extraerClavesDeLecturaPublica(datosServidor);
    for (const r of extraidas.rubros) {
      this.rubros.add(r);
    }
    for (const a of extraidas.aportantes) {
      this.aportantes.add(a);
    }
    for (const e of extraidas.estados) {
      this.estados.add(e);
    }
    this.registrarVista(vistaAtlas);
  }

  /** Devuelve una copia inmutable del conjunto cerrado de claves del turno. */
  snapshot(): ConjuntoClavesServidor {
    return {
      rubros: new Set(this.rubros),
      aportantes: new Set(this.aportantes),
      estados: new Set(this.estados),
      vistasSugeridas: [...this.vistasSugeridas],
    };
  }
}

const turnosActivos = new Map<string, TurnoAgente>();

/** Crea un único objeto `TurnoAgente` aislado para este `turnoId`. */
export function abrirTurno(turnoId: string): TurnoAgente {
  if (turnosActivos.has(turnoId)) {
    throw new Error(`El turno ${turnoId} ya está abierto.`);
  }
  const turno = new TurnoAgente(turnoId);
  turnosActivos.set(turnoId, turno);
  return turno;
}

/** Obtiene el objeto `TurnoAgente` del turno en curso (nunca por destinatarioHash). */
export function obtenerTurno(
  turnoId: string | undefined,
): TurnoAgente | undefined {
  if (!turnoId) {
    return undefined;
  }
  return turnosActivos.get(turnoId);
}

/** Cierra el turno, libera su objeto del registro y devuelve su snapshot inmutable. */
export function cerrarTurno(
  turnoId: string | undefined,
): ConjuntoClavesServidor {
  if (!turnoId) {
    return CONJUNTO_CLAVES_VACIO;
  }
  const turno = turnosActivos.get(turnoId);
  turnosActivos.delete(turnoId);
  return turno ? turno.snapshot() : CONJUNTO_CLAVES_VACIO;
}

/** Cantidad de turnos actualmente abiertos (útil para comprobar que no quedan fugas). */
export function cantidadTurnosActivos(): number {
  return turnosActivos.size;
}
