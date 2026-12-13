const BASE_URL = "https://www.datos.gov.co";
const MAX_INTENTOS = 4;
const ESPERA_BASE_MS = 600;
const TAMANO_PAGINA = 1000;
const TAMANO_LOTE_IN = 40;

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface OpcionesRed {
  fetchImpl?: FetchLike;
  esperaBaseMs?: number;
}

export interface MetadatosVistaSocrata {
  id: string;
  nombre: string;
  publicador: string;
  actualizadoEn: string | null;
  url: string;
}

function esperar(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchConReintento(
  url: string,
  opciones?: OpcionesRed,
): Promise<Response> {
  const fetchImpl = opciones?.fetchImpl ?? globalThis.fetch;
  const esperaBaseMs = opciones?.esperaBaseMs ?? ESPERA_BASE_MS;
  let ultimoError: unknown;
  for (let intento = 1; intento <= MAX_INTENTOS; intento++) {
    try {
      const res = await fetchImpl(url, {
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
      await esperar(esperaBaseMs * 2 ** (intento - 1));
    }
  }
  throw ultimoError instanceof Error
    ? ultimoError
    : new Error(`Error al consultar ${url}`);
}

export async function obtenerMetadatosVista(
  id: string,
  opciones?: OpcionesRed,
): Promise<MetadatosVistaSocrata> {
  const res = await fetchConReintento(
    `${BASE_URL}/api/views/${id}.json`,
    opciones,
  );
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

export async function consultarConteo(
  datasetId: string,
  where?: string,
  opciones?: OpcionesRed,
): Promise<number> {
  const url = new URL(`${BASE_URL}/resource/${datasetId}.json`);
  url.searchParams.set("$select", "count(*) as total");
  if (where) url.searchParams.set("$where", where);

  const res = await fetchConReintento(url.toString(), opciones);
  const filas = (await res.json()) as Array<{ total?: string | number }>;
  const bruto = filas[0]?.total;
  if (bruto === undefined || bruto === null || !/^\d+$/.test(String(bruto))) {
    throw new Error(
      `Respuesta inválida de count(*) en ${datasetId}: ${JSON.stringify(filas)}`,
    );
  }
  return Number.parseInt(String(bruto), 10);
}

export interface ConsultaSocrata {
  datasetId: string;
  select: readonly string[];
  where?: string;
  order?: string;
  group?: string;
  tamanoPagina?: number;
  /** Por defecto true cuando no es una consulta agregada ($group). */
  verificarConteo?: boolean;
  /** Columna cuyos valores deben ser únicos y no vacíos en el resultado. */
  claveUnica?: string;
}

export async function consultarPaginado<T = Record<string, unknown>>(
  consulta: ConsultaSocrata,
  opciones?: OpcionesRed,
): Promise<T[]> {
  const limite = consulta.tamanoPagina ?? TAMANO_PAGINA;
  const verificarConteo =
    consulta.verificarConteo ?? consulta.group === undefined;

  const esperado = verificarConteo
    ? await consultarConteo(consulta.datasetId, consulta.where, opciones)
    : null;

  if (esperado === 0) return [];

  const filas: T[] = [];

  for (let offset = 0; ; offset += limite) {
    const url = new URL(`${BASE_URL}/resource/${consulta.datasetId}.json`);
    url.searchParams.set("$select", consulta.select.join(","));
    if (consulta.where) url.searchParams.set("$where", consulta.where);
    if (consulta.group) url.searchParams.set("$group", consulta.group);
    if (consulta.order) url.searchParams.set("$order", consulta.order);
    url.searchParams.set("$limit", String(limite));
    url.searchParams.set("$offset", String(offset));

    const res = await fetchConReintento(url.toString(), opciones);
    const pagina = (await res.json()) as T[];
    if (!Array.isArray(pagina)) {
      throw new Error(
        `Respuesta no tabular en ${consulta.datasetId} (offset ${offset})`,
      );
    }

    if (pagina.length === 0) {
      if (esperado !== null && filas.length < esperado) {
        throw new Error(
          `Paginación truncada en ${consulta.datasetId}: página vacía en offset ${offset} (${filas.length} recibidas de ${esperado} esperadas según count(*))`,
        );
      }
      break;
    }

    filas.push(...pagina);

    if (esperado !== null && filas.length > esperado) {
      throw new Error(
        `Conteo inconsistente en ${consulta.datasetId}: recibidas ${filas.length} filas, count(*) reportó ${esperado}`,
      );
    }

    if (pagina.length < limite) {
      if (esperado !== null && filas.length !== esperado) {
        throw new Error(
          `Paginación truncada en ${consulta.datasetId}: página corta en offset ${offset} (${filas.length} recibidas de ${esperado} esperadas según count(*))`,
        );
      }
      break;
    }

    if (esperado !== null && filas.length === esperado) {
      break;
    }
  }

  if (esperado !== null && filas.length !== esperado) {
    throw new Error(
      `Paginación incompleta en ${consulta.datasetId}: recibidas ${filas.length} filas de ${esperado} esperadas según count(*)`,
    );
  }

  if (consulta.claveUnica) {
    const clave = consulta.claveUnica;
    const vistos = new Set<string>();
    for (const fila of filas) {
      const val = String((fila as Record<string, unknown>)[clave] ?? "").trim();
      if (!val) {
        throw new Error(
          `Clave única "${clave}" vacía en ${consulta.datasetId}`,
        );
      }
      if (vistos.has(val)) {
        throw new Error(
          `Clave única "${clave}" duplicada ("${val}") en ${consulta.datasetId}`,
        );
      }
      vistos.add(val);
    }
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
  opciones?: OpcionesRed & { tamanoLote?: number; tamanoPagina?: number },
): Promise<T[]> {
  const unicos = [...new Set(valores.filter((v) => v.length > 0))].sort();
  if (unicos.length === 0) return [];

  const tamanoLote = opciones?.tamanoLote ?? TAMANO_LOTE_IN;
  const tamanoPagina = opciones?.tamanoPagina ?? 5000;
  const resultados: T[] = [];

  for (let i = 0; i < unicos.length; i += tamanoLote) {
    const lote = unicos.slice(i, i + tamanoLote);
    const where = `${columna} in(${lote.map(escaparLiteralSoql).join(",")})`;
    const filas = await consultarPaginado<T>(
      {
        datasetId,
        select,
        where,
        order,
        tamanoPagina,
        verificarConteo: true,
      },
      opciones,
    );
    resultados.push(...filas);
  }
  return resultados;
}
