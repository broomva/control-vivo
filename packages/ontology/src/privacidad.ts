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

/** Clasificación de las lecturas operativas. Los marcadores contradictorios
 * impiden afirmar que sea jurídica, sin alterar el nombre de la fuente. */
export function esPersonaJuridica(registro: RegistroParte): boolean {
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
  if (
    "clasificacion" in rec &&
    rec.clasificacion !== undefined &&
    rec.clasificacion !== "juridica_verificada"
  ) {
    return false;
  }
  if ("tipoDocumento" in rec && rec.tipoDocumento !== undefined) {
    if (
      typeof rec.tipoDocumento !== "string" ||
      rec.tipoDocumento.trim().toUpperCase() !== "NIT"
    ) {
      return false;
    }
  }
  return true;
}

/** Algunas fuentes ponen un documento en el campo del nombre. */
export function nombrePublicable(registro: RegistroParte): boolean {
  const compacto = registro.nombre.replace(/[.\s-]/g, "");
  return compacto.length > 0 && !/^\d+$/.test(compacto);
}

export interface PartePublica {
  id: string;
  /** Nombre literal de la fuente o vacío si el campo no contiene un nombre. */
  nombre: string;
  publica: boolean;
}

/** Una parte lista para mostrar: el nombre ya pasó por `nombrePublicable`. */
export function partePublica(registro: RegistroParte): PartePublica {
  const publica = nombrePublicable(registro);
  return {
    id: registro.id,
    nombre: publica ? registro.nombre : "",
    publica,
  };
}
