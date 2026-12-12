export interface Fuente {
  id: string;
  nombre: string;
  publicador: string;
  url: string;
  filas: number;
}
export interface Meta {
  extraidoEn: string;
  corteDatos: string;
  filtro: string;
  fuentes: Fuente[];
  totales: {
    contratos: number;
    valorCop: string;
    pagadoCop: string;
    facturadoCop: string;
    entidades: number;
    proveedoresJuridicos: number;
    contratosPersonaNatural: number;
    municipios: number;
  };
  advertencias: string[];
}
export interface ContratoSecop {
  id: string;
  url: string;
  firmadoEn: string;
  entidad: {
    nit: string;
    nombre: string;
    orden: string;
    departamento: string;
    municipio: string;
    divipola: string;
  };
  proveedor: {
    tipo: "juridica" | "natural" | "otro";
    id: string;
    nombre: string | null;
  };
  modalidad: string;
  justificacion: string;
  tipoContrato: string;
  unspsc: string;
  objeto: string | null;
  valorCop: string;
  facturadoCop: string;
  pagadoCop: string;
  fuentes: Record<
    "pgn" | "sgp" | "sgr" | "propiosTerritoriales" | "credito" | "propios",
    string
  >;
}
export interface Empresa {
  nit: string;
  nombre: string;
  contratos: number;
  valorCop: string;
  pagadoCop: string;
  secopRegistradoEn: string | null;
  ruesMatriculadoEn: string | null;
  ciiu: string | null;
  estadoMatricula: string | null;
  ultimoAnoRenovado: string | number | null;
  senales: { codigo: string; detalle: string }[];
}
export interface Lugar {
  divipola: string;
  municipio: string;
  departamento: string;
  contratos: number;
  valorCop: string;
  pagadoCop: string;
  entidades: number;
  proveedores: number;
}
export type Capa =
  | "fuente"
  | "orden"
  | "entidad"
  | "modalidad"
  | "tipo"
  | "estado"
  | "decision"
  | "aportante"
  | "fondo"
  | "rubro"
  | "proveedor"
  | "etapa";
export interface NodoFondo {
  id: string;
  capa: Capa;
  etiqueta: string;
  valorCop: string;
}
export interface Enlace {
  origen: string;
  destino: string;
  valorCop: string;
  contratos: number;
}
export interface RedFondos {
  capas: Capa[];
  nodos: NodoFondo[];
  enlaces: Enlace[];
}
export interface Semana {
  semana: string;
  valorCop: string;
  pagadoCop: string;
}
export interface LecturaFondo extends RedFondos {
  actualizadoEn: string;
  ultimoEvento: number | string | null;
}
export interface Evaluacion {
  id: string;
  decision: string;
  alertas: string[];
  rubro: string | null;
}
export interface Reproduccion {
  corteDatos: string;
  motorCommit: string;
  contratos: Evaluacion[];
  limites: string[];
}
export interface Sismo {
  reproduccion?: Reproduccion;
  meta: Meta;
  contratos: ContratoSecop[];
  territorio: Lugar[];
  proveedores: Empresa[];
  flujo: RedFondos;
  semanas: Semana[];
}
export function proveedor(c: ContratoSecop) {
  return c.proveedor.tipo === "natural"
    ? "Persona natural"
    : (c.proveedor.nombre ?? "Sin nombre publicado");
}
