import divipolaJson from "./divipola.json";

export interface MunicipioDivipola {
  codigo: string;
  municipio: string;
  departamento: string;
  codigoDepartamento: string;
}

/** Catálogo oficial DIVIPOLA (DANE, datos.gov.co gdxc-w37w), ordenado por código. */
export const DIVIPOLA: readonly MunicipioDivipola[] = divipolaJson;

const POR_CODIGO = new Map<string, MunicipioDivipola>(
  DIVIPOLA.map((m) => [m.codigo, m]),
);

const CODIGO_MUNICIPIO = /^\d{5}$/;

export function esMunicipioValido(codigo: string): boolean {
  return CODIGO_MUNICIPIO.test(codigo) && POR_CODIGO.has(codigo);
}

export function municipioPorCodigo(codigo: string): MunicipioDivipola | null {
  if (!CODIGO_MUNICIPIO.test(codigo)) return null;
  return POR_CODIGO.get(codigo) ?? null;
}
