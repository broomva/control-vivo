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

/** La clasificación mercantil no condiciona el nombre de la fuente. */
export function nombrePublicable(registro: RegistroParte): boolean {
  return registro.nombre.trim().length > 0;
}

export interface PartePublica {
  id: string;
  /** Nombre literal de la fuente. */
  nombre: string;
  publica: boolean;
}

/** Una parte lista para mostrar: el nombre ya pasó por `nombrePublicable`. */
export function partePublica(registro: RegistroParte): PartePublica {
  const publica = nombrePublicable(registro);
  return {
    id: registro.id,
    nombre: registro.nombre,
    publica,
  };
}
