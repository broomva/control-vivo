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
      /** Columna `proveedores.verificacion` (jsonb), tal como está guardada. */
      verificacion: unknown;
    };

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
