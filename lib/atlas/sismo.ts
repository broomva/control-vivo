import type { z } from "zod";
import type { esquemaNecesidad, esquemaReproduccion } from "./opcionales";
export interface Fuente {
  id: string;
  nombre: string;
  publicador: string;
  url: string;
  filas: number;
}
export interface Cobertura {
  contratosConPagoReportado?: number;
  contratosConFacturacionReportada?: number;
}
export interface Meta {
  extraidoEn: string;
  corteDatos: string;
  filtro: string;
  fuentes: Fuente[];
  totales: Cobertura & {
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
  plataforma?: "secop_i" | "secop_ii";
  pagoDisponible?: boolean;
  facturacionDisponible?: boolean;
  id: string;
  url: string;
  firmadoEn: string;
  entidad: {
    nitDisponible?: boolean;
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
  facturadoCop?: string | null;
  pagadoCop?: string | null;
  fuentes: Record<
    "pgn" | "sgp" | "sgr" | "propiosTerritoriales" | "credito" | "propios",
    string
  >;
}
export interface Empresa {
  contratosConPagoReportado?: number;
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
  notaRegistro?: string | null;
  senales: {
    codigo: string;
    detalle: string;
    fuente?: string | null;
    fechaFuente?: string | null;
  }[];
}
export interface Lugar {
  contratosConPagoReportado?: number;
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
export interface Semana extends Cobertura {
  semana: string;
  valorCop: string;
  pagadoCop: string;
}
export interface LecturaFondo extends RedFondos {
  actualizadoEn: string;
  ultimoEvento: number | string | null;
}
export type Reproduccion = z.infer<typeof esquemaReproduccion>;
export type Evaluacion = Reproduccion["contratos"][number];
export type Necesidad = z.infer<typeof esquemaNecesidad>;
export interface Sismo {
  reproduccion?: Reproduccion;
  necesidad?: Necesidad;
  meta: Meta;
  contratos: ContratoSecop[];
  territorio: Lugar[];
  proveedores: Empresa[];
  flujo: RedFondos;
  semanas: Semana[];
}
// Los importes de compatibilidad de una fuente sin reporte no son pagos.
export function conPago(
  c: ContratoSecop,
): c is ContratoSecop & { pagadoCop: string } {
  return c.pagoDisponible !== false && typeof c.pagadoCop === "string";
}
export function conFactura(
  c: ContratoSecop,
): c is ContratoSecop & { facturadoCop: string } {
  return (
    c.facturacionDisponible !== false && typeof c.facturadoCop === "string"
  );
}
export function proveedor(c: ContratoSecop) {
  return c.proveedor.tipo === "natural"
    ? "Persona natural"
    : (c.proveedor.nombre ?? "Sin nombre publicado");
}

const dominios = new Set([
  "community.secop.gov.co",
  "www.contratos.gov.co",
  "www.datos.gov.co",
]);
export function enlacePublico(url: string) {
  try {
    const destino = new URL(url);
    if (
      destino.protocol === "https:" &&
      !destino.username &&
      !destino.password &&
      dominios.has(destino.host)
    )
      return destino.href;
  } catch {
    return undefined;
  }
}
