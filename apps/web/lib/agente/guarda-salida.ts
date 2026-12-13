/**
 * Guarda de salida en el servidor, ejecutada antes de llamar a Kapso.
 *
 * Bloquea cualquier borrador conversacional que contenga:
 * 1. Números de documento (patrones de NIT o cédula / teléfono crudo).
 * 2. Códigos internos de rubro (`AGU-01`, `SAL-02`, `ALIM-01`, etc.).
 * 3. Palabras acusatorias (las señales se comunican solo como hechos verificables).
 * 4. Enlaces o dominios fuera de los 7 tipos cerrados de `enlaces.ts`.
 * 5. Cualquier cifra monetaria o número de 4+ dígitos que no aparezca en los
 *    resultados de herramientas de este turno.
 */
import { type EnlaceAgente, TIPOS_ENLACE_AGENTE, urlDeEnlace } from "./enlaces";

export type CodigoViolacionGuarda =
  | "NUMERO_DOCUMENTO"
  | "CODIGO_RUBRO_INTERNO"
  | "PALABRA_ACUSATORIA"
  | "ENLACE_NO_AUTORIZADO"
  | "NUMERO_NO_RESPALDADO";

export interface ViolacionGuarda {
  codigo: CodigoViolacionGuarda;
  detalle: string;
}

export interface ResultadoGuardaSalida {
  ok: boolean;
  violaciones: ViolacionGuarda[];
  enlacesValidados: EnlaceAgente[];
  notaCorreccion: string | null;
}

/** Límite legible por mensaje de WhatsApp al dividir respuestas largas. */
export const LIMITE_PARTE_WHATSAPP = 1500;

const PATRONES_DOCUMENTO: readonly RegExp[] = [
  // NIT con dígito de verificación: 901234567-8 o 901.234.567-8
  /\b\d{3}\.\d{3}\.\d{3}-\d\b/g,
  /\b\d{8,10}-\d\b/g,
  // Etiqueta explícita NIT / cédula / C.C. / documento seguida de dígitos
  /\b(?:nit|c\.?\s*c\.?|c[eé]dula|documento|identificaci[oó]n)\s*(?:n[°º.]?|#|:)?\s*\d[\d.\-\s]{5,14}\d\b/gi,
  // Teléfono colombiano crudo (57 + 3XXXXXXXXX o 3XXXXXXXXX de 10 dígitos)
  /\b(?:\+?57[\s-]?)?3\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/g,
];

// Códigos internos de rubro estilo AGU-01, SAL-02, ALIM-01 (excluye prefijos de contratos SECOP como CO1.PCCNTR)
const PATRON_CODIGO_RUBRO = /(?<![A-Za-z0-9.])\b[A-Z]{2,5}-\d{2,3}\b/g;

// Palabras acusatorias normalizadas sin tildes (comparadas sobre texto normalizado)
const PALABRAS_ACUSATORIAS: readonly RegExp[] = [
  /\bcorrupt[oa]s?\b/g,
  /\bcorrupcion\b/g,
  /\bladron(?:es|a|as)?\b/g,
  /\brob(?:o|aron|ando|an|ar)\b/g,
  /\bestaf(?:a|as|ador(?:es|a|as)?|aron|ando)\b/g,
  /\bfraud(?:e|es|ulent[oa]s?)\b/g,
  /\bdelit(?:o|os)\b/g,
  /\bdelincuent(?:e|es)\b/g,
  /\bcriminal(?:es)?\b/g,
  /\bdesfalc(?:o|os|aron)\b/g,
  /\bsoborn(?:o|os|aron)\b/g,
  /\bcoima(?:s)?\b/g,
  /\bpeculado\b/g,
  /\bcohecho\b/g,
  /\btestaferr(?:o|os|a|as)\b/g,
  /\blavado de activos\b/g,
  /\bcartelizacion\b/g,
  /\bculpabl(?:e|es)\b/g,
  /\bilegal(?:es|mente)?\b/g,
  /\bilicit[oa]s?\b/g,
];

const PATRON_MARKDOWN_LINK = /\[([^\]]*)\]\(([^)\s]+)\)/g;
const PATRON_URL_EXPLICITA =
  /(?:https?:\/\/|ftp:\/\/|mailto:|www\.)[^\s<>()[\]"'`]+/gi;
const PATRON_DOMINIO_DESNUDO =
  /(?<![@/\w.-])\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|co|org|net|gov|edu|io|app|dev|ai|me|xyz|info|biz|example|test)(?:\/[^\s<>()[\]"'`]*)?\b/gi;

function normalizarSinTildes(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function limpiarPuntuacionFinalUrl(url: string): string {
  return url.replace(/[.,;:!?)'"»]+$/g, "");
}

/**
 * Construye el mapa exacto `url -> EnlaceAgente` de todos los enlaces cerrados
 * válidos para esta base y conjunto de claves públicas de rubro.
 */
export function construirMapaEnlacesCerrados(
  urlBase: string,
  clavesRubroValidas: ReadonlySet<string>,
): Map<string, EnlaceAgente> {
  const mapa = new Map<string, EnlaceAgente>();
  for (const kind of TIPOS_ENLACE_AGENTE) {
    if (kind === "vista_rubro") {
      for (const key of clavesRubroValidas) {
        const par: EnlaceAgente = { kind: "vista_rubro", key };
        mapa.set(urlDeEnlace(urlBase, par), par);
      }
    } else {
      const par: EnlaceAgente = { kind, key: null };
      mapa.set(urlDeEnlace(urlBase, par), par);
    }
  }
  return mapa;
}

/**
 * Extrae el conjunto normalizado de dígitos presentes en los resultados de las
 * herramientas ejecutadas en este turno, incluyendo equivalentes abreviados en
 * millones / mil millones (p. ej. `300000000` habilita `300000000`, `300`, `300.0`).
 */
export function extraerNumerosDeHerramientas(
  resultadosHerramientas: readonly unknown[],
): Set<string> {
  const permitidos = new Set<string>();
  const texto = JSON.stringify(resultadosHerramientas);
  if (!texto || texto === "[]") return permitidos;

  // Extrae todas las secuencias numéricas del JSON de resultados (enteros y decimales)
  const coincidencias = texto.match(/\d+(?:[.,]\d+)*/g) ?? [];
  for (const token of coincidencias) {
    const soloDigitos = token.replace(/[.,]/g, "");
    if (!soloDigitos) continue;
    permitidos.add(soloDigitos);
    const sinCerosIzq = soloDigitos.replace(/^0+/, "") || "0";
    permitidos.add(sinCerosIzq);

    // Si es un monto grande en COP, permite también su expresión redondeada en miles, millones o mil millones
    if (sinCerosIzq.length >= 6 && /^\d+$/.test(sinCerosIzq)) {
      const n = Number(sinCerosIzq);
      if (Number.isFinite(n)) {
        for (const divisor of [1_000, 1_000_000, 1_000_000_000]) {
          if (n >= divisor) {
            const q = n / divisor;
            permitidos.add(String(Math.round(q)));
            permitidos.add(String(Math.floor(q)));
            permitidos.add(q.toFixed(1).replace(".", ""));
            permitidos.add(q.toFixed(2).replace(".", ""));
            permitidos.add(q.toFixed(1));
            permitidos.add(q.toFixed(2));
          }
        }
      }
    }
  }

  return permitidos;
}

/**
 * Normaliza un número citado por el modelo (moneda `$300.000.000`, `300 millones`,
 * `1.250`, `2026`, etc.) y comprueba si existe en el conjunto extraído de las
 * herramientas de este turno.
 */
function numeroEstaRespaldado(
  expresion: string,
  numerosPermitidos: ReadonlySet<string>,
): boolean {
  const limpio = expresion.trim().toLowerCase();
  const numMatch = /\d[\d.,\s]*/.exec(limpio);
  if (!numMatch) return true;
  const crudo = numMatch[0].replace(/\s+/g, "").replace(/[.,]+$/, "");
  const soloDigitos = crudo.replace(/[.,]/g, "");
  const sinCeros = soloDigitos.replace(/^0+/, "") || "0";

  if (numerosPermitidos.has(soloDigitos) || numerosPermitidos.has(sinCeros)) {
    return true;
  }

  // Formato decimal colombiano o inglés (`12,5` o `12.5`) frente a `toFixed(1|2)` de millones/miles de millones
  const decimalNorm = crudo.replace(",", ".");
  if (/^\d+\.\d{1,2}$/.test(decimalNorm)) {
    const f = Number(decimalNorm);
    if (
      numerosPermitidos.has(decimalNorm) ||
      numerosPermitidos.has(f.toFixed(1)) ||
      numerosPermitidos.has(f.toFixed(2)) ||
      numerosPermitidos.has(String(Math.round(f)))
    ) {
      return true;
    }
  }

  // Expresión con escala explícita (`$300 millones`, `1,5 mil millones`, `200 mil COP`)
  if (/(?:mil\s+millones|millones|mill[oó]n|mil\b)/i.test(limpio)) {
    const escala = /mil\s+millones/i.test(limpio)
      ? 1_000_000_000
      : /millon/i.test(limpio)
        ? 1_000_000
        : 1_000;
    const baseNum = Number(
      crudo.replace(/\.(?=\d{3}\b)/g, "").replace(",", "."),
    );
    if (Number.isFinite(baseNum)) {
      const expandido = String(Math.round(baseNum * escala));
      if (numerosPermitidos.has(expandido)) return true;
    }
  }

  return false;
}

export function evaluarGuardaSalida(params: {
  texto: string;
  resultadosHerramientas: readonly unknown[];
  urlBase: string;
  clavesRubroValidas?: ReadonlySet<string>;
}): ResultadoGuardaSalida {
  const violaciones: ViolacionGuarda[] = [];
  const enlacesValidados: EnlaceAgente[] = [];
  const clavesRubroValidas = params.clavesRubroValidas ?? new Set<string>();
  const mapaEnlaces = construirMapaEnlacesCerrados(
    params.urlBase,
    clavesRubroValidas,
  );

  // 4. Enlaces (se evalúan primero para poder retirar URLs cerradas válidas antes de revisar números/códigos)
  let textoSinEnlacesValidos = params.texto;
  for (const m of params.texto.matchAll(PATRON_MARKDOWN_LINK)) {
    violaciones.push({
      codigo: "ENLACE_NO_AUTORIZADO",
      detalle: `Enlace Markdown no permitido: ${m[0]}`,
    });
  }

  const urlsEncontradas = new Set<string>();
  for (const m of params.texto.matchAll(PATRON_URL_EXPLICITA)) {
    const limpia = limpiarPuntuacionFinalUrl(m[0]);
    if (limpia) urlsEncontradas.add(limpia);
  }

  for (const url of urlsEncontradas) {
    const par = mapaEnlaces.get(url);
    if (par) {
      if (
        !enlacesValidados.some((e) => e.kind === par.kind && e.key === par.key)
      ) {
        enlacesValidados.push(par);
      }
      textoSinEnlacesValidos = textoSinEnlacesValidos.split(url).join(" ");
    } else {
      violaciones.push({
        codigo: "ENLACE_NO_AUTORIZADO",
        detalle: `URL fuera de los tipos cerrados: ${url}`,
      });
    }
  }

  // Dominios desnudos que hayan quedado fuera de las URLs cerradas válidas
  for (const m of textoSinEnlacesValidos.matchAll(PATRON_DOMINIO_DESNUDO)) {
    violaciones.push({
      codigo: "ENLACE_NO_AUTORIZADO",
      detalle: `Dominio fuera de los tipos cerrados: ${m[0]}`,
    });
  }

  // 1. Números de documento (NIT, cédula, teléfono crudo)
  for (const patron of PATRONES_DOCUMENTO) {
    patron.lastIndex = 0;
    const hit = patron.exec(textoSinEnlacesValidos);
    if (hit) {
      violaciones.push({
        codigo: "NUMERO_DOCUMENTO",
        detalle: `Posible documento o teléfono detectado: ${hit[0]}`,
      });
      break;
    }
  }

  // 2. Códigos internos de rubro (`AGU-01`, `SAL-02`, etc.)
  PATRON_CODIGO_RUBRO.lastIndex = 0;
  const hitRubro = PATRON_CODIGO_RUBRO.exec(textoSinEnlacesValidos);
  if (hitRubro) {
    violaciones.push({
      codigo: "CODIGO_RUBRO_INTERNO",
      detalle: `Código interno de rubro detectado: ${hitRubro[0]}`,
    });
  }

  // 3. Palabras acusatorias
  const normalizado = normalizarSinTildes(textoSinEnlacesValidos);
  for (const patron of PALABRAS_ACUSATORIAS) {
    patron.lastIndex = 0;
    const hit = patron.exec(normalizado);
    if (hit) {
      violaciones.push({
        codigo: "PALABRA_ACUSATORIA",
        detalle: `Término acusatorio prohibido: ${hit[0]}`,
      });
      break;
    }
  }

  // 5. Cualquier cifra monetaria o número de 4+ dígitos no presente en las herramientas de este turno
  const numerosPermitidos = extraerNumerosDeHerramientas(
    params.resultadosHerramientas,
  );
  const citasNumericas = new Set<string>();

  // 5a. Expresiones monetarias explícitas (`$...`, `... COP`, `... millones`, `... mil millones`)
  const patronDinero =
    /(?:\$\s*\d[\d.,]*(?:\s*(?:mil\s+millones|millones|mill[oó]n|mil))?|\b\d[\d.,]*\s*(?:COP|pesos|mil\s+millones|millones|mill[oó]n)\b)/gi;
  for (const m of textoSinEnlacesValidos.matchAll(patronDinero)) {
    citasNumericas.add(m[0].trim());
  }

  // 5b. Cualquier número de 4 o más dígitos (con o sin separadores de miles)
  const patron4Digitos = /\b\d[\d.,]*\d\b/g;
  for (const m of textoSinEnlacesValidos.matchAll(patron4Digitos)) {
    const soloDig = m[0].replace(/[.,]/g, "");
    if (soloDig.length >= 4) {
      citasNumericas.add(m[0].trim());
    }
  }

  for (const cita of citasNumericas) {
    if (!numeroEstaRespaldado(cita, numerosPermitidos)) {
      violaciones.push({
        codigo: "NUMERO_NO_RESPALDADO",
        detalle: `Cifra sin respaldo en los resultados de herramientas de este turno: ${cita}`,
      });
      break;
    }
  }

  if (violaciones.length === 0) {
    return {
      ok: true,
      violaciones: [],
      enlacesValidados,
      notaCorreccion: null,
    };
  }

  const resumenMotivos = violaciones
    .map((v) => `${v.codigo}: ${v.detalle}`)
    .join("; ");
  return {
    ok: false,
    violaciones,
    enlacesValidados: [],
    notaCorreccion:
      `Su borrador fue detenido por la guarda de salida (${resumenMotivos}). ` +
      "Reescriba la respuesta en español de Colombia tratando de usted, sin incluir números de documento (NIT/cédula), " +
      "ni códigos internos de rubro, ni palabras acusatorias, ni enlaces distintos a los devueltos por las herramientas, " +
      "y usando únicamente cifras presentes en los resultados de las herramientas de este turno.",
  };
}

/**
 * Divide un texto largo respetando el límite legible de WhatsApp sin cortar
 * URLs ni palabras a la mitad.
 */
export function partirMensajeWhatsApp(
  texto: string,
  maxLargo = LIMITE_PARTE_WHATSAPP,
): string[] {
  const limpio = texto.trim();
  if (!limpio) return [];
  if (limpio.length <= maxLargo) return [limpio];

  const partes: string[] = [];
  let restante = limpio;

  while (restante.length > maxLargo) {
    const ventana = restante.slice(0, maxLargo);
    let corte = ventana.lastIndexOf("\n\n");
    if (corte < Math.floor(maxLargo * 0.4)) {
      corte = ventana.lastIndexOf("\n");
    }
    if (corte < Math.floor(maxLargo * 0.4)) {
      corte = ventana.lastIndexOf(" ");
    }
    if (corte <= 0) {
      corte = maxLargo;
    }
    partes.push(restante.slice(0, corte).trim());
    restante = restante.slice(corte).trim();
  }

  if (restante) {
    partes.push(restante);
  }
  return partes;
}
