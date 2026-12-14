import { nombrePublicable } from "@control-vivo/ontology";
import { campoExcluido } from "./agente/evidencia-numerica";
import { enlacePublico } from "./atlas/sismo";
import { formatearCop } from "./formato";
import {
  type ContratoSolicitud,
  redactarSolicitud,
  rutasSugeridas,
  TERMINO_SOLICITUD,
  textoSinDocumentos,
} from "./rutas-control";

export const REVISION_CASO =
  "En entidades públicas, Control Vivo nunca bloquea. Eleva la alerta para que actúe la autoridad competente. Una persona debe revisar y radicar los borradores.";

export const AVISO_CASO =
  "Preparé el caso y los borradores de solicitud; responde CASO en las próximas veinticuatro horas para verlos.";

/** Cierra el texto de WhatsApp: el agente prepara un caso por mensaje. */
export const PIE_CASO =
  "Preparo un caso por mensaje. Para otra alerta, envía otro mensaje con su ID de la Mesa o el contrato SECOP.";

const BLANCO = "________________";

// El hecho libre de una alerta puede nombrar personas naturales, así que el
// caso no lo copia: sin plantilla, nombra la regla que dio la señal.
function senal(codigo: string): string {
  return /^[A-Z0-9_]{1,60}$/.test(codigo)
    ? codigo.toLowerCase().replaceAll("_", " ")
    : "sin código";
}
const CONTACTO = `Nombre: ${BLANCO}\nContacto para recibir la respuesta: ${BLANCO}`;
const ID_SECOP = /^CO1\.[A-Z]{2,12}\.\d{1,18}$/u;
const ENTIDAD_PUBLICA =
  /^(?:alcald[ií]a|municipio|departamento|gobernaci[oó]n|distrito|ministerio|secretar[ií]a|instituto|unidad administrativa|hospital|empresa social del estado|universidad|agencia|corporaci[oó]n aut[oó]noma|superintendencia|fondo|servicio nacional|establecimiento p[uú]blico)\b/iu;

type RutaControl = ReturnType<typeof rutasSugeridas>[number];

interface BorradorControl {
  ruta: RutaControl["id"];
  destinatario: string;
  asunto: string;
  referencia: { id: string; url?: string };
  hechos: string;
  fundamento: string;
  peticion: string;
  nombre: string;
  contacto: string;
  texto: string;
}

export interface AlertaParaCaso {
  codigo: string;
  datos?: Record<string, unknown>;
  reproduccion?: boolean;
}

const PRECIO = {
  hecho:
    "La lectura señala un precio unitario superior a la referencia disponible.",
  soportes:
    "el estudio de mercado, las cotizaciones comparables y el cálculo del precio unitario",
};

const HECHOS = new Map([
  ["SOBRECOSTO", PRECIO],
  ["SOBREPRECIO", PRECIO],
  ["PRECIO_SOBRE_REFERENCIA", PRECIO],
  [
    "COTIZACION_UNICA",
    {
      hecho: "La lectura señala una sola cotización registrada.",
      soportes:
        "la cotización registrada, las invitaciones enviadas y la justificación de la comparación de mercado",
    },
  ],
  [
    "SIN_EXPERIENCIA",
    {
      hecho:
        "La lectura no registra contratos previos para acreditar la experiencia del proveedor.",
      soportes:
        "los requisitos de experiencia y los soportes con los que se verificó su cumplimiento",
    },
  ],
  [
    "CAPACIDAD_FINANCIERA",
    {
      hecho:
        "La lectura señala una diferencia entre el monto de la compra y la capacidad financiera informada.",
      soportes:
        "la evaluación de capacidad financiera y su relación con el monto de la compra",
    },
  ],
  [
    "PROVEEDOR_ACTIVIDAD_AJENA",
    {
      hecho:
        "La lectura señala que la actividad registrada del proveedor requiere cotejo con el objeto de la compra.",
      soportes:
        "el objeto contractual y los soportes de la actividad económica del proveedor",
    },
  ],
  [
    "PROVEEDOR_EN_REVISION",
    {
      hecho:
        "La lectura señala que la verificación del proveedor está pendiente.",
      soportes:
        "los requisitos aplicables y los soportes de verificación del proveedor",
    },
  ],
  [
    "FACTURA_DUPLICADA",
    {
      hecho:
        "La lectura señala una coincidencia entre registros de facturación.",
      soportes:
        "los soportes de facturación y la verificación de la coincidencia entre registros",
    },
  ],
]);

const MONTOS = [
  ["precioUnitarioCop", "Precio unitario"],
  ["p25Cop", "Banda de referencia inferior"],
  ["medianaCop", "Mediana de referencia"],
  ["p75Cop", "Banda de referencia superior"],
  ["montoCop", "Monto registrado en la alerta"],
  ["montoFacturaCop", "Monto de la factura"],
  ["diferenciaCop", "Diferencia registrada"],
  ["montoSolicitadoCop", "Monto solicitado"],
  ["saldoCop", "Saldo registrado"],
  ["facturadoCop", "Total facturado"],
  ["asignadoCop", "Monto asignado"],
  ["disponibleCop", "Saldo disponible"],
  ["faltanteCop", "Faltante"],
  ["sinRespaldoCop", "Sin respaldo"],
  ["montoMaximoCop", "Monto máximo"],
  ["topeCop", "Tope"],
  ["usadoCop", "Monto utilizado"],
] as const;

/** Los campos con etiqueta propia, en el orden en que aparecen en los hechos. */
export const CAMPOS_MONTO = MONTOS.map(([campo]) => campo);
const ETIQUETAS = new Map<string, string>(MONTOS);
const ORDEN = new Map<string, number>(CAMPOS_MONTO.map((c, i) => [c, i]));
// Toda cifra de una alerta es un campo «…Cop» con un entero. El caso las lleva
// todas, tenga o no etiqueta propia: la lista de etiquetas no decide qué cifras
// llegan al borrador.
const CAMPO_MONTO = /^[a-z][A-Za-z0-9]{0,60}Cop$/;

const SOLICITUDES = {
  veeduria: [
    "Solicitud de seguimiento ciudadano",
    "Solicito hacer seguimiento al expediente, pedir los soportes indicados y comunicar el resultado de la revisión.",
  ],
  fiscal: [
    "Solicitud de valoración fiscal",
    "Solicito valorar si los hechos ameritan una actuación de control fiscal y comunicar el trámite que corresponda.",
  ],
  disciplinaria: [
    "Solicitud de valoración disciplinaria",
    "Solicito valorar los soportes para determinar si procede una actuación disciplinaria y comunicar el trámite que corresponda.",
  ],
  penal: [
    "Solicitud de valoración de antecedentes",
    "Solicito valorar los documentos y determinar si corresponde iniciar alguna actuación de su competencia.",
  ],
  popular: [
    "Borrador de solicitud de protección del patrimonio público",
    "Solicito valorar si los hechos sustentados con el expediente requieren medidas de protección del patrimonio público.",
  ],
} as const;

export function idSecopParaCaso(id: unknown): string | undefined {
  return typeof id === "string" && ID_SECOP.test(id) ? id : undefined;
}

/** Solo la ficha pública del proceso. Se descartan parámetros ajenos a la referencia. */
export function enlaceSecopParaCaso(url: string): string | undefined {
  const publica = enlacePublico(url);
  if (!publica) return;
  const destino = new URL(publica);
  if (
    destino.hostname !== "community.secop.gov.co" ||
    destino.pathname !== "/Public/Tendering/OpportunityDetail/Index"
  )
    return;
  const id = idSecopParaCaso(destino.searchParams.get("noticeUID"));
  if (id) return `${destino.origin}${destino.pathname}?noticeUID=${id}`;
}

function entero(valor: unknown): string | null {
  if (typeof valor === "number" && Number.isSafeInteger(valor)) {
    valor = String(valor);
  }
  return typeof valor === "string" && /^-?\d{1,18}$/.test(valor) ? valor : null;
}

function etiquetaDeCampo(campo: string): string {
  const palabras = campo
    .slice(0, -3)
    .replace(/([A-Z]+|[0-9]+)/g, " $1")
    .toLowerCase();
  return palabras.charAt(0).toUpperCase() + palabras.slice(1);
}

/** Cada cifra entera de la alerta: primero las de etiqueta propia, luego por nombre. */
function cifras(datos: Record<string, unknown>) {
  return Object.keys(datos)
    .filter((campo) => CAMPO_MONTO.test(campo))
    .flatMap((campo) => {
      const monto = entero(datos[campo]);
      if (monto === null) return [];
      const etiqueta = ETIQUETAS.get(campo) ?? etiquetaDeCampo(campo);
      return [{ campo, etiqueta, monto }];
    })
    .sort(
      (a, b) =>
        (ORDEN.get(a.campo) ?? CAMPOS_MONTO.length) -
          (ORDEN.get(b.campo) ?? CAMPOS_MONTO.length) ||
        (a.campo < b.campo ? -1 : a.campo > b.campo ? 1 : 0),
    );
}

/** Proyección de los únicos datos de alerta que necesita el borrador. */
export function datosParaCaso(datos: Record<string, unknown>) {
  const n = entero(datos.n);
  return Object.fromEntries([
    ...cifras(datos).map(({ campo, monto }) => [campo, monto]),
    ...(n === null ? [] : [["n", n]]),
  ]);
}

export function prepararCaso(
  alerta: AlertaParaCaso,
  contrato?: ContratoSolicitud,
) {
  const id = idSecopParaCaso(contrato?.id) ?? BLANCO;
  const url = enlaceSecopParaCaso(contrato?.url ?? "");
  const referencia = { id, url };
  const entidad = textoSinDocumentos(contrato?.entidad.trim() ?? "");
  const destinatario =
    ENTIDAD_PUBLICA.test(entidad) &&
    /^[\p{L} .()&-]{1,120}$/u.test(entidad) &&
    nombrePublicable({
      clase: "aportante",
      id,
      nombre: entidad,
      tipo: "publico",
    })
      ? entidad
      : "Entidad contratante";
  const regla = HECHOS.get(alerta.codigo);
  const datos = alerta.datos ?? {};
  // Cada cifra que trae la alerta (las mismas que muestra la Mesa) va a los
  // hechos: el borrador no elige cuáles importan.
  const montos = cifras(datos);
  // Un conteo de compras solo se muestra si es positivo.
  const n = regla === PRECIO ? entero(datos.n) : null;
  const muestras = n !== null && Number(n) > 0 ? n : null;
  const hechos = textoSinDocumentos(
    [
      `Indicios para pedir explicaciones: ${regla?.hecho ?? `El control registró la señal «${senal(alerta.codigo)}», que requiere verificar los soportes del expediente.`}`,
      ...(alerta.reproduccion
        ? ["Origen: evaluación del motor con el corte público de SECOP."]
        : []),
      ...montos.map(
        ({ etiqueta, monto }) => `${etiqueta}: ${formatearCop(monto)}.`,
      ),
      ...(muestras ? [`Compras en la referencia: ${muestras}.`] : []),
      "Estos indicios no constituyen prueba de irregularidad.",
    ].join(" "),
    referencia,
  );
  const rutas = rutasSugeridas(alerta.codigo);
  const borradores: BorradorControl[] = rutas.map((ruta) => {
    const base = {
      ruta: ruta.id,
      destinatario: ruta.id === "peticion" ? destinatario : ruta.entidad,
      referencia,
      hechos,
      fundamento: ruta.base,
      nombre: BLANCO,
      contacto: BLANCO,
    };
    if (ruta.id === "peticion") {
      const asunto = "Derecho de petición de documentos";
      const peticion = `Solicito copia, en versión pública, de ${regla?.soportes ?? "las cotizaciones, los anexos y los informes de supervisión"} que reposen en el expediente. Solicito informar qué explica la señal registrada.`;
      return {
        ...base,
        asunto,
        peticion,
        texto: redactarSolicitud(
          { hecho: hechos, peticion },
          { ...referencia, entidad: destinatario },
        ),
      };
    }
    const [asunto, peticion] = SOLICITUDES[ruta.id];
    return {
      ...base,
      asunto,
      peticion,
      texto: [
        `Destinatario: ${ruta.entidad}`,
        `Asunto: ${asunto}`,
        `Contrato: ${id}\nEnlace SECOP: ${url ?? BLANCO}`,
        hechos,
        `Fundamento: ${ruta.base}`,
        peticion,
        CONTACTO,
      ].join("\n\n"),
    };
  });
  return {
    hechos,
    rutas,
    borradores,
    evidencia: {
      id: idSecopParaCaso(id),
      urlSecop: url,
      hecho: [...borradores.map((b) => b.fundamento), TERMINO_SOLICITUD].join(
        ". ",
      ),
      // La guarda no toma como respaldo un campo cuyo nombre parece un dato
      // personal o un código (precioUnitarioCop contiene «nit»); esas cifras
      // van con un nombre neutro para que respalden el texto del caso.
      ...Object.fromEntries(
        montos.map(({ campo, monto }, indice) => [
          campo === "precioUnitarioCop"
            ? "precioPorUnidadCop"
            : campoExcluido.test(campo)
              ? `cifra${indice + 1}Cop`
              : campo,
          monto,
        ]),
      ),
      n: muestras ?? undefined,
    },
  };
}

/** Todos los borradores íntegros, cada uno con sus hechos y su referencia. */
export function textoCompletoCaso(
  caso: ReturnType<typeof prepararCaso>,
): string {
  return [REVISION_CASO, ...caso.borradores.map((b) => b.texto)].join("\n\n");
}

/**
 * El texto para WhatsApp, cerrado por PIE_CASO: si pasa de 4096 caracteres,
 * los borradores comparten hechos y referencia.
 */
export function textoCaso(caso: ReturnType<typeof prepararCaso>): string {
  const partes = caso.borradores.map((b) => b.texto);
  const completo = textoCompletoCaso(caso);
  // El canal admite 4096 caracteres. Los borradores extensos comparten hechos
  // y referencia al inicio, con el resto de cada solicitud íntegro.
  if (completo.length + PIE_CASO.length + 2 <= 4096)
    return `${completo}\n\n${PIE_CASO}`;
  const { id, url } = caso.borradores[0].referencia;
  const referencia = `Contrato: ${id}\nEnlace SECOP: ${url ?? BLANCO}`;
  const hechoPeticion = `Hecho que deseo revisar: ${caso.hechos}`;
  const solicitudes = partes.map((texto) =>
    texto
      .split("\n\n")
      .filter(
        (parrafo) =>
          parrafo !== referencia &&
          parrafo !== caso.hechos &&
          parrafo !== hechoPeticion,
      )
      .join("\n\n"),
  );
  return [
    REVISION_CASO,
    referencia,
    caso.hechos,
    ...solicitudes,
    PIE_CASO,
  ].join("\n\n");
}
