import {
  CONJUNTO_CLAVES_VACIO,
  type ConjuntoClavesServidor,
  extraerClavesDeLecturaPublica,
  type ParEnlace,
} from "./enlaces";

interface AcumuladorTurno {
  rubros: Set<string>;
  aportantes: Set<string>;
  estados: Set<string>;
  vistasSugeridas: ParEnlace[];
}

const acumuladoresPorDestinatario = new Map<string, AcumuladorTurno>();

function obtenerOCrear(principalId: string): AcumuladorTurno {
  let actual = acumuladoresPorDestinatario.get(principalId);
  if (!actual) {
    actual = {
      rubros: new Set<string>(),
      aportantes: new Set<string>(),
      estados: new Set<string>(),
      vistasSugeridas: [],
    };
    acumuladoresPorDestinatario.set(principalId, actual);
  }
  return actual;
}

/** Reinicia el conjunto cerrado de claves del servidor al iniciar un turno. */
export function reiniciarClavesTurno(principalId: string | undefined): void {
  if (!principalId) {
    return;
  }
  acumuladoresPorDestinatario.set(principalId, {
    rubros: new Set<string>(),
    aportantes: new Set<string>(),
    estados: new Set<string>(),
    vistasSugeridas: [],
  });
}

/** Registra una vista estática decidida por código según la herramienta ejecutada. */
export function registrarVistaEnTurno(
  principalId: string | undefined,
  par: ParEnlace,
): void {
  if (!principalId) {
    return;
  }
  const acc = obtenerOCrear(principalId);
  const existe = acc.vistasSugeridas.some(
    (v) => v.kind === par.kind && v.key === par.key,
  );
  if (!existe) {
    acc.vistasSugeridas.push(par);
  }
}

/**
 * Registra claves válidas (`rubros`, `aportantes`, `estados`) extraídas
 * exclusivamente del cuerpo JSON devuelto por el servidor. Nunca acepta
 * argumentos ni texto generado por el modelo.
 */
export function registrarLecturaPublicaEnTurno(
  principalId: string | undefined,
  datosServidor: unknown,
  vistaAtlas: ParEnlace,
): void {
  if (!principalId) {
    return;
  }
  const acc = obtenerOCrear(principalId);
  const extraidas = extraerClavesDeLecturaPublica(datosServidor);
  for (const r of extraidas.rubros) {
    acc.rubros.add(r);
  }
  for (const a of extraidas.aportantes) {
    acc.aportantes.add(a);
  }
  for (const e of extraidas.estados) {
    acc.estados.add(e);
  }
  registrarVistaEnTurno(principalId, vistaAtlas);
}

/** Consume y devuelve el conjunto cerrado de claves del servidor para este turno. */
export function consumirClavesTurno(
  principalId: string | undefined,
): ConjuntoClavesServidor {
  if (!principalId) {
    return CONJUNTO_CLAVES_VACIO;
  }
  const acc = acumuladoresPorDestinatario.get(principalId);
  acumuladoresPorDestinatario.delete(principalId);
  if (!acc) {
    return CONJUNTO_CLAVES_VACIO;
  }
  return {
    rubros: acc.rubros,
    aportantes: acc.aportantes,
    estados: acc.estados,
    vistasSugeridas: acc.vistasSugeridas,
  };
}
