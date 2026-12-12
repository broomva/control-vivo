const BASE_URL = "https://www.datos.gov.co";
const MAX_INTENTOS = 4;
const ESPERA_BASE_MS = 600;
const TAMANO_PAGINA = 1000;
const TAMANO_LOTE_IN = 40;

export interface MetadatosVistaSocrata {
  id: string;
  nombre: string;
  publicador: string;
  actualizadoEn: string | null;
  url: string;
}

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchConReintento(url: string): Promise<Response> {
  let ultimoError: unknown;
  for (let intento = 1; intento <= MAX_INTENTOS; intento++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      if (res.ok) return res;
      if (res.status >= 500 || res.status === 429) {
        ultimoError = new Error(`HTTP ${res.status} en ${url}`);
      } else {
        const detalle = await res.text();
        throw new Error(
          `HTTP ${res.status} en ${url}: ${detalle.slice(0, 200)}`,
        );
      }
    } catch (error) {
      ultimoError = error;
    }
    if (intento < MAX_INTENTOS) {
      await esperar(ESPERA_BASE_MS * 2 ** (intento - 1));
    }
  }
  throw ultimoError instanceof Error
    ? ultimoError
    : new Error(`Error al consultar ${url}`);
}

export async function obtenerMetadatosVista(
  id: string,
): Promise<MetadatosVistaSocrata> {
  const res = await fetchConReintento(`${BASE_URL}/api/views/${id}.json`);
  const data = (await res.json()) as {
    name?: string;
    attribution?: string;
    tableAuthor?: { displayName?: string };
    rowsUpdatedAt?: number;
  };
  return {
    id,
    nombre: (data.name ?? id).trim(),
    publicador: (
      data.attribution ??
      data.tableAuthor?.displayName ??
      "datos.gov.co"
    ).trim(),
    actualizadoEn:
      typeof data.rowsUpdatedAt === "number"
        ? new Date(data.rowsUpdatedAt * 1000).toISOString()
        : null,
    url: `${BASE_URL}/resource/${id}.json`,
  };
}

export interface ConsultaSocrata {
  datasetId: string;
  select: readonly string[];
  where?: string;
  order?: string;
  group?: string;
  tamanoPagina?: number;
}

export async function consultarPaginado<T = Record<string, unknown>>(
  consulta: ConsultaSocrata,
): Promise<T[]> {
  const limite = consulta.tamanoPagina ?? TAMANO_PAGINA;
  const filas: T[] = [];

  for (let offset = 0; ; offset += limite) {
    const url = new URL(`${BASE_URL}/resource/${consulta.datasetId}.json`);
    url.searchParams.set("$select", consulta.select.join(","));
    if (consulta.where) url.searchParams.set("$where", consulta.where);
    if (consulta.group) url.searchParams.set("$group", consulta.group);
    if (consulta.order) url.searchParams.set("$order", consulta.order);
    url.searchParams.set("$limit", String(limite));
    url.searchParams.set("$offset", String(offset));

    const res = await fetchConReintento(url.toString());
    const pagina = (await res.json()) as T[];
    filas.push(...pagina);
    if (pagina.length < limite) break;
  }

  return filas;
}

function escaparLiteralSoql(valor: string): string {
  return `'${valor.replace(/'/g, "''")}'`;
}

export async function consultarPorLista<T = Record<string, unknown>>(
  datasetId: string,
  columna: string,
  valores: readonly string[],
  select: readonly string[],
  order?: string,
): Promise<T[]> {
  const unicos = [...new Set(valores.filter((v) => v.length > 0))].sort();
  if (unicos.length === 0) return [];

  const resultados: T[] = [];
  for (let i = 0; i < unicos.length; i += TAMANO_LOTE_IN) {
    const lote = unicos.slice(i, i + TAMANO_LOTE_IN);
    const where = `${columna} in(${lote.map(escaparLiteralSoql).join(",")})`;
    const filas = await consultarPaginado<T>({
      datasetId,
      select,
      where,
      order,
      tamanoPagina: 5000,
    });
    resultados.push(...filas);
  }
  return resultados;
}
