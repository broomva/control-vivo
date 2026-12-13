import {
  FILTRO_CORE,
  pesosDesdeDecimal,
} from "../../../../scripts/datos/transformar";

export const CONJUNTO_CONTRATOS = "jbjy-vk9h";
export const CONJUNTO_FACTURAS = "ibyt-yi2f";
export const CONJUNTO_PAGOS = "uymx-8p3j";
export const FILTRO_EMERGENCIA_SECOP = FILTRO_CORE;

const BASE_DATOS_GOV = "https://www.datos.gov.co";
const TAMANO_PAGINA_DEFECTO = 200;
const TAMANO_PAGINA_MAX = 1000;
const TOPE_FILAS_DEFECTO = 1000;
const TOPE_FILAS_MAX = 5000;
const TAMANO_LOTE_IDS_DEFECTO = 100;
const REINTENTOS_MAX = 3;

const COLUMNAS_CONTRATOS = [
  "id_contrato",
  "fecha_de_firma",
  "fecha_de_fin_del_contrato",
  "nombre_entidad",
  "nit_entidad",
  "departamento",
  "ciudad",
  "tipodocproveedor",
  "documento_proveedor",
  "proveedor_adjudicado",
  "tipo_de_contrato",
  "codigo_de_categoria_principal",
  "objeto_del_contrato",
  "valor_del_contrato",
  "ultima_actualizacion",
  ":updated_at",
] as const;

const COLUMNAS_FACTURAS = [
  "id_contrato",
  "id_pago",
  "fecha_factura",
  "estado",
  "valor_total",
  "pago_confirmado",
  ":updated_at",
] as const;

const COLUMNAS_PAGOS = [
  "id_del_contrato",
  "id_de_pago",
  "estado",
  "valor_a_pagar",
  "fecha_real_de_pago",
  ":updated_at",
] as const;

export interface MarcasAguaSecop {
  contratos: string | null;
  facturas: string | null;
  pagos: string | null;
}

export interface TruncadoSecop {
  contratos: boolean;
  facturas: boolean;
  pagos: boolean;
}

export interface ContratoSecopVivo {
  id: string;
  firmadoEn: string | null;
  finEn: string | null;
  entidadNombre: string;
  entidadNit: string;
  departamento: string;
  municipio: string;
  tipoDocumentoProveedor: string;
  documentoProveedor: string;
  proveedorNombre: string;
  tipoContrato: string;
  unspsc: string;
  objeto: string | null;
  valorCop: string;
  actualizadoEn: string | null;
}

export interface FacturaSecopViva {
  secopId: string;
  contratoId: string;
  idPago: string | null;
  fechaFactura: string | null;
  estado: string;
  valorTotalCop: string;
  pagoConfirmado: boolean | null;
  actualizadoEn: string | null;
}

export interface PagoSecopVivo {
  secopId: string;
  contratoId: string;
  idPago: string | null;
  estado: string;
  valorAPagarCop: string;
  fechaReal: string | null;
  actualizadoEn: string | null;
}

export interface OpcionesConsultaSecop {
  marcasAgua: MarcasAguaSecop;
  contratosConocidos: readonly string[];
  contratosPendientesHistorial?: readonly string[];
  tamanoPagina?: number;
  topeFilas?: number;
  tamanoLoteIds?: number;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
  esperarMs?: (ms: number) => Promise<void>;
}

export interface ResultadoConsultaSecop {
  contratos: ContratoSecopVivo[];
  facturas: FacturaSecopViva[];
  pagos: PagoSecopVivo[];
  marcasAguaNuevas: MarcasAguaSecop;
  topeAlcanzado: boolean;
  truncado: TruncadoSecop;
  paginasConsultadas: number;
}

function escaparLiteralSocrata(valor: string): string {
  return valor.replaceAll("'", "''");
}

function normalizarTimestampSocrata(valor: string): string {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) {
    throw new Error(`Marca de agua inválida para Socrata: ${valor}`);
  }
  return fecha.toISOString();
}

export function construirWhereIncremental(
  filtroBase: string,
  campoFecha: string,
  desde: string | null,
): string {
  if (!desde) return filtroBase;
  const iso = normalizarTimestampSocrata(desde);
  const condicion = `${campoFecha} >= '${escaparLiteralSocrata(iso)}'`;
  return filtroBase ? `(${filtroBase}) AND ${condicion}` : condicion;
}

export function construirUrlSocrata(
  conjunto: string,
  params: Record<string, string>,
  baseUrl = BASE_DATOS_GOV,
): string {
  const base = baseUrl.replace(/\/+$/, "");
  const url = new URL(`${base}/resource/${conjunto}.json`);
  for (const [clave, valor] of Object.entries(params)) {
    url.searchParams.set(clave, valor);
  }
  return url.toString();
}

function dineroSeguro(valor: unknown): string {
  if (valor === null || valor === undefined) return "0";
  const texto = String(valor).trim();
  if (!texto) return "0";
  try {
    const pesos = pesosDesdeDecimal(texto);
    return pesos < 0n ? "0" : pesos.toString();
  } catch {
    return "0";
  }
}

function fechaIso(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpia = valor.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(limpia);
  return match ? match[1] : null;
}

function timestampIso(valor: unknown): string | null {
  if (typeof valor !== "string" || !valor.trim()) return null;
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
}

function mayorTimestamp(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(b).getTime() > new Date(a).getTime() ? b : a;
}

function booleanoOpcional(valor: unknown): boolean | null {
  if (typeof valor === "boolean") return valor;
  if (typeof valor === "string") {
    const lower = valor.trim().toLowerCase();
    if (lower === "true" || lower === "si" || lower === "sí") return true;
    if (lower === "false" || lower === "no") return false;
  }
  return null;
}

function enteroAcotado(
  valor: number | undefined,
  defecto: number,
  minimo: number,
  maximo: number,
): number {
  if (valor === undefined || !Number.isFinite(valor)) return defecto;
  return Math.max(minimo, Math.min(maximo, Math.trunc(valor)));
}

async function consultarJsonConReintento<T>(
  url: string,
  headers: Record<string, string>,
  fetchImpl: typeof fetch,
  esperarMs: (ms: number) => Promise<void>,
): Promise<T[]> {
  let ultimoError: unknown;
  for (let intento = 0; intento < REINTENTOS_MAX; intento++) {
    try {
      const respuesta = await fetchImpl(url, {
        headers,
        signal: AbortSignal.timeout(30_000),
      });
      if (respuesta.ok) {
        const datos = (await respuesta.json()) as unknown;
        if (!Array.isArray(datos)) {
          throw new Error(`Respuesta inesperada de Socrata en ${url}`);
        }
        return datos as T[];
      }
      const reintentable =
        respuesta.status === 429 ||
        (respuesta.status >= 500 && respuesta.status < 600);
      if (!reintentable || intento === REINTENTOS_MAX - 1) {
        const cuerpo = (await respuesta.text()).slice(0, 200);
        throw new Error(`Socrata HTTP ${respuesta.status}: ${cuerpo}`);
      }
      ultimoError = new Error(`Socrata HTTP ${respuesta.status}`);
    } catch (error) {
      ultimoError = error;
      if (intento === REINTENTOS_MAX - 1) throw error;
    }
    await esperarMs(300 * 2 ** intento);
  }
  throw ultimoError instanceof Error
    ? ultimoError
    : new Error("Error consultando Socrata.");
}

interface CrudoContrato {
  id_contrato?: string;
  fecha_de_firma?: string;
  fecha_de_fin_del_contrato?: string;
  nombre_entidad?: string;
  nit_entidad?: string;
  departamento?: string;
  ciudad?: string;
  tipodocproveedor?: string;
  documento_proveedor?: string;
  proveedor_adjudicado?: string;
  tipo_de_contrato?: string;
  codigo_de_categoria_principal?: string;
  objeto_del_contrato?: string;
  valor_del_contrato?: string;
  ultima_actualizacion?: string;
  ":updated_at"?: string;
}

interface CrudoFactura {
  id_contrato?: string;
  id_pago?: string;
  fecha_factura?: string;
  estado?: string;
  valor_total?: string;
  pago_confirmado?: boolean | string;
  ":updated_at"?: string;
}

interface CrudoPago {
  id_del_contrato?: string;
  id_de_pago?: string;
  estado?: string;
  valor_a_pagar?: string;
  fecha_real_de_pago?: string;
  ":updated_at"?: string;
}

function normalizarContrato(fila: CrudoContrato): ContratoSecopVivo | null {
  const id = fila.id_contrato?.trim();
  if (!id) return null;
  const actualizado =
    timestampIso(fila[":updated_at"]) ??
    timestampIso(fila.ultima_actualizacion);
  return {
    id,
    firmadoEn: fechaIso(fila.fecha_de_firma),
    finEn: fechaIso(fila.fecha_de_fin_del_contrato),
    entidadNombre: fila.nombre_entidad?.trim() || "Entidad sin nombre",
    entidadNit: fila.nit_entidad?.replace(/\D/g, "") || "",
    departamento: fila.departamento?.trim() || "",
    municipio: fila.ciudad?.trim() || "",
    tipoDocumentoProveedor: fila.tipodocproveedor?.trim() || "",
    documentoProveedor: fila.documento_proveedor?.trim() || "",
    // Nombre exactamente como SECOP lo publica.
    proveedorNombre: fila.proveedor_adjudicado?.trim() || "",
    tipoContrato: fila.tipo_de_contrato?.trim() || "",
    unspsc: fila.codigo_de_categoria_principal?.trim() || "",
    objeto: fila.objeto_del_contrato?.trim() || null,
    valorCop: dineroSeguro(fila.valor_del_contrato),
    actualizadoEn: actualizado,
  };
}

function normalizarFactura(
  fila: CrudoFactura,
  indice: number,
): FacturaSecopViva | null {
  const contratoId = fila.id_contrato?.trim();
  if (!contratoId) return null;
  const idPago = fila.id_pago?.trim() || null;
  const fechaFactura = fechaIso(fila.fecha_factura);
  const valorTotalCop = dineroSeguro(fila.valor_total);
  const secopId = idPago
    ? `${contratoId}:${idPago}`
    : `${contratoId}:${fechaFactura ?? "sin-fecha"}:${valorTotalCop}:${indice}`;
  return {
    secopId,
    contratoId,
    idPago,
    fechaFactura,
    estado: fila.estado?.trim() || "Sin estado",
    valorTotalCop,
    pagoConfirmado: booleanoOpcional(fila.pago_confirmado),
    actualizadoEn: timestampIso(fila[":updated_at"]),
  };
}

function normalizarPago(fila: CrudoPago, indice: number): PagoSecopVivo | null {
  const contratoId = fila.id_del_contrato?.trim();
  if (!contratoId) return null;
  const idPago = fila.id_de_pago?.trim() || null;
  const fechaReal = fechaIso(fila.fecha_real_de_pago);
  const valorAPagarCop = dineroSeguro(fila.valor_a_pagar);
  const secopId = idPago
    ? `${contratoId}:${idPago}`
    : `${contratoId}:${fechaReal ?? "sin-fecha"}:${valorAPagarCop}:${indice}`;
  return {
    secopId,
    contratoId,
    idPago,
    estado: fila.estado?.trim() || "Sin estado",
    valorAPagarCop,
    fechaReal,
    actualizadoEn: timestampIso(fila[":updated_at"]),
  };
}

function dividirEnLotes(
  valores: readonly string[],
  tamano: number,
): string[][] {
  const lotes: string[][] = [];
  for (let i = 0; i < valores.length; i += tamano) {
    lotes.push(valores.slice(i, i + tamano));
  }
  return lotes;
}

export async function obtenerCorteIncrementalSecop(
  opciones: OpcionesConsultaSecop,
): Promise<ResultadoConsultaSecop> {
  const tamanoPagina = enteroAcotado(
    opciones.tamanoPagina,
    TAMANO_PAGINA_DEFECTO,
    1,
    TAMANO_PAGINA_MAX,
  );
  const topeFilas = enteroAcotado(
    opciones.topeFilas,
    TOPE_FILAS_DEFECTO,
    1,
    TOPE_FILAS_MAX,
  );
  const tamanoLoteIds = enteroAcotado(
    opciones.tamanoLoteIds,
    TAMANO_LOTE_IDS_DEFECTO,
    1,
    200,
  );
  const baseUrl = opciones.baseUrl ?? BASE_DATOS_GOV;
  const fetchImpl = opciones.fetchImpl ?? fetch;
  const env = opciones.env ?? process.env;
  const esperarMs =
    opciones.esperarMs ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  const headers: Record<string, string> = { Accept: "application/json" };
  const token = env.SOCRATA_APP_TOKEN?.trim();
  if (token) headers["X-App-Token"] = token;

  let filasConsumidas = 0;
  let paginasConsultadas = 0;

  async function paginar<T>(
    conjunto: string,
    columnas: readonly string[],
    where: string,
    order: string,
  ): Promise<{ filas: T[]; truncado: boolean }> {
    if (filasConsumidas >= topeFilas) {
      return { filas: [], truncado: true };
    }
    const acumuladas: T[] = [];
    let offset = 0;
    let truncado = false;
    while (filasConsumidas < topeFilas) {
      const restante = topeFilas - filasConsumidas;
      const limite = Math.min(tamanoPagina, restante);
      const url = construirUrlSocrata(
        conjunto,
        {
          $select: columnas.join(","),
          $where: where,
          $order: order,
          $limit: String(limite),
          $offset: String(offset),
        },
        baseUrl,
      );
      const pagina = await consultarJsonConReintento<T>(
        url,
        headers,
        fetchImpl,
        esperarMs,
      );
      paginasConsultadas++;
      acumuladas.push(...pagina);
      filasConsumidas += pagina.length;
      if (pagina.length < limite) {
        break;
      }
      offset += pagina.length;
      if (filasConsumidas >= topeFilas) {
        truncado = true;
        break;
      }
    }
    return { filas: acumuladas, truncado };
  }

  // 1. Contratos nuevos o actualizados en el alcance de la emergencia.
  const whereContratos = construirWhereIncremental(
    FILTRO_EMERGENCIA_SECOP,
    ":updated_at",
    opciones.marcasAgua.contratos,
  );
  const resContratos = await paginar<CrudoContrato>(
    CONJUNTO_CONTRATOS,
    COLUMNAS_CONTRATOS,
    whereContratos,
    ":updated_at asc, id_contrato asc",
  );
  const truncadoContratos = resContratos.truncado;
  const contratos = resContratos.filas
    .map(normalizarContrato)
    .filter((c): c is ContratoSecopVivo => c !== null);

  let marcaContratos = opciones.marcasAgua.contratos;
  if (!truncadoContratos) {
    for (const c of contratos) {
      marcaContratos = mayorTimestamp(marcaContratos, c.actualizadoEn);
    }
  }

  const conocidosSet = new Set(
    opciones.contratosConocidos.map((id) => id.trim()).filter(Boolean),
  );
  const pendientesSet = new Set(
    (opciones.contratosPendientesHistorial ?? [])
      .map((id) => id.trim())
      .filter(Boolean),
  );
  const nuevosIds = [
    ...new Set([
      ...pendientesSet,
      ...contratos.map((c) => c.id).filter((id) => !conocidosSet.has(id)),
    ]),
  ].sort();
  const nuevosSet = new Set(nuevosIds);
  const existentesIds = [
    ...new Set([
      ...[...conocidosSet].filter((id) => !nuevosSet.has(id)),
      ...contratos
        .map((c) => c.id)
        .filter((id) => conocidosSet.has(id) && !nuevosSet.has(id)),
    ]),
  ].sort();

  async function consultarPorContratos<T>(
    conjunto: string,
    campoContrato: string,
    columnas: readonly string[],
    ids: readonly string[],
    desde: string | null,
  ): Promise<{ filas: T[]; truncado: boolean }> {
    if (ids.length === 0) return { filas: [], truncado: false };
    if (filasConsumidas >= topeFilas) return { filas: [], truncado: true };
    const salida: T[] = [];
    let truncado = false;
    for (const lote of dividirEnLotes(ids, tamanoLoteIds)) {
      if (filasConsumidas >= topeFilas) {
        truncado = true;
        break;
      }
      const lista = lote
        .map((id) => `'${escaparLiteralSocrata(id)}'`)
        .join(",");
      const filtroIds = `${campoContrato} in (${lista})`;
      const where = construirWhereIncremental(filtroIds, ":updated_at", desde);
      const resLote = await paginar<T>(
        conjunto,
        columnas,
        where,
        `:updated_at asc, ${campoContrato} asc`,
      );
      salida.push(...resLote.filas);
      if (resLote.truncado) {
        truncado = true;
        break;
      }
    }
    return { filas: salida, truncado };
  }

  // 2. Facturas: para contratos nuevos o pendientes sin marca de agua; para conocidos, >= marca de agua.
  const resFacturasNuevos = await consultarPorContratos<CrudoFactura>(
    CONJUNTO_FACTURAS,
    "id_contrato",
    COLUMNAS_FACTURAS,
    nuevosIds,
    null,
  );
  const resFacturasExistentes = await consultarPorContratos<CrudoFactura>(
    CONJUNTO_FACTURAS,
    "id_contrato",
    COLUMNAS_FACTURAS,
    existentesIds,
    opciones.marcasAgua.facturas,
  );
  const truncadoFacturas =
    truncadoContratos ||
    resFacturasNuevos.truncado ||
    resFacturasExistentes.truncado;
  const facturasPorClave = new Map<string, FacturaSecopViva>();
  let idxFactura = 0;
  for (const cruda of [
    ...resFacturasNuevos.filas,
    ...resFacturasExistentes.filas,
  ]) {
    const f = normalizarFactura(cruda, idxFactura++);
    if (f) facturasPorClave.set(f.secopId, f);
  }
  const facturas = [...facturasPorClave.values()];
  let marcaFacturas = opciones.marcasAgua.facturas;
  if (!truncadoFacturas) {
    for (const f of facturas) {
      marcaFacturas = mayorTimestamp(marcaFacturas, f.actualizadoEn);
    }
  }

  // 3. Pagos: para contratos nuevos o pendientes sin marca de agua; para conocidos, >= marca de agua.
  const resPagosNuevos = await consultarPorContratos<CrudoPago>(
    CONJUNTO_PAGOS,
    "id_del_contrato",
    COLUMNAS_PAGOS,
    nuevosIds,
    null,
  );
  const resPagosExistentes = await consultarPorContratos<CrudoPago>(
    CONJUNTO_PAGOS,
    "id_del_contrato",
    COLUMNAS_PAGOS,
    existentesIds,
    opciones.marcasAgua.pagos,
  );
  const truncadoPagos =
    truncadoContratos || resPagosNuevos.truncado || resPagosExistentes.truncado;
  const pagosPorClave = new Map<string, PagoSecopVivo>();
  let idxPago = 0;
  for (const crudo of [...resPagosNuevos.filas, ...resPagosExistentes.filas]) {
    const p = normalizarPago(crudo, idxPago++);
    if (p) pagosPorClave.set(p.secopId, p);
  }
  const pagos = [...pagosPorClave.values()];
  let marcaPagos = opciones.marcasAgua.pagos;
  if (!truncadoPagos) {
    for (const p of pagos) {
      marcaPagos = mayorTimestamp(marcaPagos, p.actualizadoEn);
    }
  }

  const truncado: TruncadoSecop = {
    contratos: truncadoContratos,
    facturas: truncadoFacturas,
    pagos: truncadoPagos,
  };
  const topeAlcanzado = truncadoContratos || truncadoFacturas || truncadoPagos;

  return {
    contratos,
    facturas,
    pagos,
    marcasAguaNuevas: {
      contratos: marcaContratos,
      facturas: marcaFacturas,
      pagos: marcaPagos,
    },
    topeAlcanzado,
    truncado,
    paginasConsultadas,
  };
}
