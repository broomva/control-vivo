/**
 * ¿Se puede mostrar el nombre de una parte (aportante o proveedor)?
 *
 * Regla única, negar por omisión y sin inferir: el nombre se muestra solo si
 * un campo persistido y explícito dice que la parte es una persona jurídica
 * y no existe ningún campo auxiliar contradictorio (`esPersonaJuridica`, `tipo`).
 * Nada se deduce de la forma del documento. Cualquier otro valor (ausente,
 * null, otro tipo, un número, un objeto, un texto desconocido o una
 * contradicción entre marcadores) queda enmascarado como anónimo.
 *
 * Todos los modelos de publicación y lecturas del agente pasan cada parte por
 * `partePublica`, que devuelve el nombre ya anonimizado: el flujo de los fondos
 * (`flujoDelFondo`, `/api/lecturas/flujo`), el Atlas de la Mesa (`leerDetalle`),
 * su cobertura anidada (`necesidades[].actores[]`), `/api/lecturas/proveedores`,
 * `/api/lecturas/pendientes` y el lector público del agente (`atlas-publico.ts`).
 *
 * Excepciones explícitas: `listarActores`, `listarProveedores`,
 * `coberturaPorMunicipio` (en el kernel; `leerDetalle` las anonimiza antes
 * de mostrarlas) y las opciones de formularios autenticados de la Mesa.
 */

/**
 * Tipos de `actor.registrar` (`TIPOS_ACTOR`) que solo pueden ser una persona
 * jurídica: entidades públicas, ONG y cooperantes. `privado` queda fuera:
 * un donante privado puede ser una persona natural.
 */
export const TIPOS_ACTOR_PERSONA_JURIDICA = [
  "publico",
  "ong",
  "cooperante",
] as const;

export const ETIQUETA_PERSONAS_NATURALES = "Personas naturales";

/** El registro persistido de una parte, sin normalizar. */
export type RegistroParte =
  | {
      clase: "aportante";
      id: string;
      nombre: string;
      /** Columna `actores.tipo`, tal como está guardada. */
      tipo: unknown;
    }
  | {
      clase: "proveedor";
      id: string;
      nombre: string;
      /** Columna `proveedores.verificacion` (jsonb) o descriptor de instantánea, tal como está guardado. */
      verificacion: unknown;
    };

/**
 * La única decisión de privacidad del proyecto: sí solo con una declaración
 * explícita `tipoPersona === "juridica"` y sin contradicciones en campos
 * auxiliares (`esPersonaJuridica`, `tipo`). Cualquier contradicción enmascara.
 */
export function nombrePublicable(registro: RegistroParte): boolean {
  if (registro.clase === "aportante") {
    const tipo = registro.tipo;
    return (
      typeof tipo === "string" &&
      (TIPOS_ACTOR_PERSONA_JURIDICA as readonly string[]).includes(tipo)
    );
  }
  const verificacion = registro.verificacion;
  if (
    typeof verificacion !== "object" ||
    verificacion === null ||
    Array.isArray(verificacion)
  ) {
    return false;
  }
  const rec = verificacion as Record<string, unknown>;
  if (rec.tipoPersona !== "juridica") {
    return false;
  }
  if (
    "esPersonaJuridica" in rec &&
    rec.esPersonaJuridica !== undefined &&
    rec.esPersonaJuridica !== true
  ) {
    return false;
  }
  if ("tipo" in rec && rec.tipo !== undefined && rec.tipo !== "juridica") {
    return false;
  }
  return true;
}

export interface PartePublica {
  id: string;
  /** El nombre registrado, o «Personas naturales» si no es publicable. */
  nombre: string;
  publica: boolean;
}

/** Una parte lista para mostrar: el nombre ya pasó por `nombrePublicable`. */
export function partePublica(registro: RegistroParte): PartePublica {
  const publica = nombrePublicable(registro);
  return {
    id: registro.id,
    nombre: publica ? registro.nombre : ETIQUETA_PERSONAS_NATURALES,
    publica,
  };
}
