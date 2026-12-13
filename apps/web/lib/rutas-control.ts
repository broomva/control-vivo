import { enlacePublico } from "./atlas/sismo";

export const RUTAS = {
  peticion: {
    id: "peticion",
    entidad: "Entidad contratante",
    uso: "Presentar un derecho de petición para obtener copias de los documentos.",
    base: "Ley 1755 de 2015",
    quien: "Cualquier persona",
  },
  veeduria: {
    id: "veeduria",
    entidad: "Veeduría ciudadana",
    uso: "Pedir información y presentar denuncias formales sobre la contratación.",
    base: "Ley 850 de 2003",
    quien: "Ciudadanos organizados en una veeduría",
  },
  fiscal: {
    id: "fiscal",
    entidad: "Contraloría General de la República",
    uso: "Informar hechos que indiquen un posible daño fiscal. En una emergencia, el control concomitante y preventivo puede aplicarse excepcionalmente a contratos en ejecución por urgencia manifiesta.",
    base: "Decreto Ley 403 de 2020, art. 54",
    quien: "Cualquier persona",
  },
  disciplinaria: {
    id: "disciplinaria",
    entidad: "Procuraduría General de la Nación",
    uso: "Presentar una queja si los documentos sustentan una posible falta disciplinaria de un servidor público.",
    base: "Ley 1952 de 2019",
    quien: "Cualquier persona",
  },
  penal: {
    id: "penal",
    entidad: "Fiscalía General de la Nación",
    uso: "Presentar una denuncia penal solo si hay hechos que puedan constituir delito.",
    base: "Ley 906 de 2004",
    quien: "Cualquier persona",
  },
  popular: {
    id: "popular",
    entidad: "Juez competente",
    uso: "Presentar una acción popular para proteger la moralidad administrativa o el patrimonio público ante una amenaza o vulneración.",
    base: "Ley 472 de 1998",
    quien: "Cualquier persona",
  },
} as const;

type Ruta = keyof typeof RUTAS;
export const POR_CODIGO: Readonly<Record<string, readonly Ruta[]>> = {
  ACTOR_DUPLICADO: ["peticion", "veeduria"],
  ACTOR_NO_ENCONTRADO: ["peticion", "veeduria"],
  COMPROMISO_NO_VIGENTE: ["peticion", "veeduria"],
  TOTAL_FUERA_DE_RANGO: ["peticion", "veeduria"],
  RUBRO_DUPLICADO: ["peticion", "veeduria"],
  RUBRO_NO_ENCONTRADO: ["peticion", "veeduria"],
  REPARTO_INVALIDO: ["peticion", "veeduria"],
  TRASLADO_INVALIDO: ["peticion", "veeduria"],
  PISO_PROTEGIDO: ["peticion", "veeduria"],
  TOPE_BAJO_LO_USADO: ["peticion", "veeduria"],
  CUPO_EXCEDIDO: ["peticion", "veeduria"],
  RUBRO_CONGELADO: ["peticion", "veeduria"],
  RUBRO_SOBRE_TOPE: ["peticion", "veeduria"],
  RUBRO_DESCONGELADO: ["peticion", "veeduria"],
  ASIGNADO_SUPERA_TOPE: ["peticion", "veeduria"],
  SALDO_RUBRO_NO_COINCIDE: ["peticion", "veeduria", "fiscal", "popular"],
  ASIGNACION_A_RESERVA: ["peticion", "veeduria"],
  ASIGNACION_NO_APARTADA: ["peticion", "veeduria"],
  ASIGNACION_NO_VIGENTE: ["peticion", "veeduria"],
  ASIGNACION_NO_CONTRATADA: ["peticion", "veeduria"],
  ASIGNACION_CON_PAGOS: ["peticion", "veeduria"],
  MONTO_NO_CUADRA: ["peticion", "veeduria"],
  SEGREGACION_DE_FUNCIONES: ["peticion", "veeduria", "disciplinaria"],
  PRECIO_SOBRE_REFERENCIA: ["peticion", "veeduria"],
  SOBRECOSTO: ["peticion", "veeduria", "fiscal", "popular"],
  PRECIO_SIN_COMPARAR: ["peticion", "veeduria"],
  FACTURA_DUPLICADA: ["peticion", "veeduria", "fiscal", "popular", "penal"],
  EMISOR_NO_COINCIDE: ["peticion", "veeduria"],
  CUFE_INVALIDO: ["peticion", "veeduria"],
  FACTURADO_SUPERA_ASIGNADO: ["peticion", "veeduria", "fiscal", "popular"],
  FACTURA_NO_COINCIDE_DIAN: ["peticion", "veeduria"],
  FACTURA_NO_ENCONTRADA_DIAN: ["peticion", "veeduria"],
  FACTURA_PARECIDA: ["peticion", "veeduria"],
  DIFERENCIA_ENTRE_FUENTES: ["peticion", "veeduria"],
  FACTURA_FUERA_DE_VIGENCIA: ["peticion", "veeduria"],
  FACTURA_NO_EN_REVISION: ["peticion", "veeduria"],
  FACTURA_NO_LIBERADA: ["peticion", "veeduria"],
  SIN_RECIBIDO: ["peticion", "veeduria"],
  SIN_SALDO_PAGABLE: ["peticion", "veeduria"],
  PAGADO_SUPERA_FACTURADO: ["peticion", "veeduria", "fiscal"],
  PAGO_SIN_FACTURA: ["peticion", "veeduria"],
  PAGO_DUPLICADO: ["peticion", "veeduria"],
  PAGO_SUPERA_ASIGNADO: ["peticion", "veeduria", "fiscal", "popular"],
  PAGO_SUPERA_CONTRATADO: ["peticion", "veeduria", "fiscal", "popular"],
  ENTREGA_PARCIAL: ["peticion", "veeduria"],
  CANTIDAD_ESPERADA_NO_COINCIDE: ["peticion", "veeduria"],
  RECIBIDO_SUPERA_ESPERADO: ["peticion", "veeduria"],
  PROVEEDOR_DUPLICADO: ["peticion", "veeduria"],
  PROVEEDOR_NO_EN_REVISION: ["peticion", "veeduria"],
  PROVEEDOR_ACTIVIDAD_AJENA: ["peticion", "veeduria"],
  PROVEEDOR_EN_REVISION: ["peticion", "veeduria"],
  PROVEEDOR_SIN_PRECALIFICAR: ["peticion", "veeduria"],
  PROVEEDOR_NO_HABILITADO: ["peticion", "veeduria"],
  PROVEEDOR_LISTA_RESTRICTIVA: ["peticion", "veeduria"],
  PROVEEDOR_CON_ANTECEDENTES: ["peticion", "veeduria"],
  PROVEEDOR_SOBRE_MAXIMO: ["peticion", "veeduria"],
  NIT_INVALIDO: ["peticion", "veeduria"],
  EMPRESA_RECIENTE: ["peticion", "veeduria"],
  SIN_EXPERIENCIA: ["peticion", "veeduria"],
  SIN_BENEFICIARIOS_FINALES: ["peticion", "veeduria"],
  CAPACIDAD_FINANCIERA: ["peticion", "veeduria"],
  VERIFICACION_NO_DISPONIBLE: ["peticion", "veeduria"],
  NECESIDAD_DUPLICADA: ["peticion", "veeduria"],
  MUNICIPIO_NO_CORRESPONDE: ["peticion", "veeduria"],
  AGENTE_NOTA: ["peticion", "veeduria"],
  AGENTE_MENSAJE: ["peticion", "veeduria"],
  MENSAJE_NO_ENCONTRADO: ["peticion", "veeduria"],
  TRANSICION_NO_PERMITIDA: ["peticion", "veeduria"],
};
export function rutasSugeridas(codigo: string) {
  const ids = Object.hasOwn(POR_CODIGO, codigo)
    ? POR_CODIGO[codigo]
    : ["peticion" as const];
  return ids.map((id) => RUTAS[id]);
}

export interface ContratoSolicitud {
  id: string;
  entidad: string;
  url?: string;
}

const MARCADORES_DOCUMENTO = new Set([
  "cédula",
  "cc",
  "nit",
  "documento",
  "identificación",
  "ti",
  "pasaporte",
  "ce",
]);
const OMITIDO = "[número omitido]";

export function textoSinDocumentos(
  texto: string,
  contrato?: Pick<ContratoSolicitud, "id" | "url">,
) {
  const url = enlacePublico(contrato?.url ?? "");
  const referencias = [
    contrato?.id,
    url && new URL(url).searchParams.get("noticeUID"),
  ];
  const importe = String.raw`\p{Nd}+(?:(?:[.,]\p{Nd}+)|(?: \p{Nd}{3}(?!\p{Nd})))*`;
  const moneda = String.raw`(?:(?:US\$|\$|\bCOP)[ ]*${importe}|${importe}[ ]*(?:COP|pesos|millones)\b)`;
  const dia = "(?:0[1-9]|[12][0-9]|3[01])";
  const mes = "(?:0[1-9]|1[0-2])";
  const anio = "(?:19[0-9]{2}|20[0-9]{2}|2100)";
  const fecha = String.raw`\b(?:${anio}-${mes}-${dia}|${dia}(?:/${mes}/|-${mes}-|\.${mes}\.)${anio})\b`;
  const protegidos = [moneda, String.raw`\bCO1\.[A-Z]{2,12}\.\d+\b`, fecha];
  for (const referencia of referencias) {
    if (referencia)
      protegidos.push(
        `(?<![\\p{L}\\p{Nd}_])${referencia.normalize("NFKC").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{Nd}_])`,
      );
  }
  const normalizado = texto.normalize("NFKC");
  const partes = normalizado.split(
    new RegExp(`(${protegidos.join("|")})`, "gu"),
  );
  let posicion = 0;
  return partes
    .map((parte, i) => {
      const inicio = posicion;
      posicion += parte.length;
      if (i % 2) return parte;
      return parte.replace(
        /\p{Nd}(?:[.,/ ()\u00a0-]*\p{Nd}){4,}/gu,
        (span, offset: number) => {
          const indice = inicio + offset;
          const siguiente = normalizado
            .slice(indice + span.length)
            .match(/^\s*(\p{L}+)/u)?.[1]
            ?.toLowerCase();
          if (!siguiente || ["de", "del", "expedida"].includes(siguiente))
            return OMITIDO;
          const anteriores =
            normalizado
              .slice(0, indice)
              .toLowerCase()
              .replace(/\bc\.\s*c\./g, "cc")
              .match(/[\p{L}\p{Nd}]+/gu)
              ?.slice(-3) ?? [];
          return anteriores.some((palabra) => MARCADORES_DOCUMENTO.has(palabra))
            ? OMITIDO
            : span;
        },
      );
    })
    .join("");
}

export function redactarSolicitud(
  alerta: { hecho: string },
  contrato?: ContratoSolicitud,
) {
  const entidad = textoSinDocumentos(contrato?.entidad.trim() ?? "", contrato);
  const referencia = textoSinDocumentos(contrato?.id ?? "", contrato);
  const enlace = textoSinDocumentos(
    enlacePublico(contrato?.url ?? "") ?? "",
    contrato,
  );
  return [
    `A la entidad contratante: ${entidad && !entidad.includes(OMITIDO) && !/^[\d.\s-]+$/.test(entidad) ? entidad : "________________"}`,
    "Asunto: Derecho de petición de documentos",
    `Contrato: ${referencia || "________________"}\nEnlace SECOP: ${enlace && !enlace.includes(OMITIDO) ? enlace : "________________"}`,
    `Hecho que deseo revisar: ${textoSinDocumentos(alerta.hecho, contrato)}`,
    "Solicito copia de las cotizaciones, los anexos escaneados y los informes de supervisión que reposen en el expediente y permitan revisar este hecho.",
    "De acuerdo con el artículo 14 de la Ley 1755 de 2015, el término general para responder esta petición de documentos es de 10 días hábiles siguientes a su recepción.",
    "Nombre: ________________\nContacto para recibir la respuesta: ________________",
  ].join("\n\n");
}
