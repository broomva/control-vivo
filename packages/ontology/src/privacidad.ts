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
      /** Solo desde el evento de inscripción del importador SECOP, nunca del JSON recibido. */
      inscripcionSecop?: boolean;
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
  const importada =
    registro.inscripcionSecop === true && rec.tipoPersona == null;
  if (!importada && rec.tipoPersona !== "juridica") {
    return false;
  }
  for (const campo of ["tipoDocumento", "tipo_documento", "document_type"]) {
    if (rec[campo] != null && rec[campo] !== "NIT") return false;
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
  return true;
}

export interface PartePublica {
  id: string;
  nombre: string;
  publica: boolean;
}

const PREFIJOS_DOCUMENTO_NUMERICO = [
  "ceduladeciudadania",
  "ceduladeextranjeria",
  "tarjetadeidentidad",
  "registrocivil",
  "permisoporprotecciontemporal",
  "permisoespecialdepermanencia",
  "documento",
  "cedula",
  "persona",
  "secop",
  "nuip",
  "nit",
  "rut",
  "ppt",
  "pep",
  "dni",
  "doc",
  "cc",
  "ce",
  "ti",
  "rc",
  "pa",
] as const;

const NOMBRE_DOCUMENTO_COMPACTO = new RegExp(
  `^(?:${PREFIJOS_DOCUMENTO_NUMERICO.join("|")})\\d+$|^(?:pasaporte|pas)[a-z]{0,3}\\d+$`,
);

function normalizarNombreIdentificador(nombre: string): string {
  return nombre
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(?:n\.?[°º]|#)/g, " ")
    .replace(
      /(?:^|[\s.:/_-]+)(?:no|nro|num|numero)\.?[\s.:/_-]*(?=[a-z]{0,3}\d)/g,
      " ",
    )
    .replace(/[\s.:/_-]+/g, "");
}

/** Algunas fuentes ponen un documento o identificador en el campo del nombre. */
export function nombrePublicable(registro: RegistroParte): boolean {
  const compacto = normalizarNombreIdentificador(registro.nombre);
  if (compacto.length === 0) return false;
  if (/^\d+$/.test(compacto)) return false;
  if (NOMBRE_DOCUMENTO_COMPACTO.test(compacto)) return false;
  return true;
}

/** Proyección pública: el nombre se conserva tal como vino, nunca un documento. */
export function partePublica(registro: RegistroParte): PartePublica {
  const publica = nombrePublicable(registro);
  return {
    id: registro.id,
    nombre: publica ? registro.nombre : "",
    publica,
  };
}
