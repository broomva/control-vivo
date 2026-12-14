import { digitosAscii } from "@control-vivo/ontology";
/**
 * Guarda de salida en el servidor, ejecutada antes de llamar a Kapso.
 *
 * Normaliza primero con NFKC, elimina caracteres invisibles/de ancho cero
 * (`\u200B-\u200F`, `\u2060-\u2064`, `\uFEFF`, `\u00AD`) y translitera dígitos
 * decimales Unicode a ASCII antes de toda regla.
 *
 * Bloquea cualquier borrador conversacional que contenga:
 * 1. Números de documento (NIT etiquetado o sin etiqueta como `900 123 456 7`,
 *    cédula) o teléfonos crudos (`+57 300 123 45 67`, ancho completo, etc.).
 * 2. Secretos, tokens o asignaciones de credenciales (`Clave: ...`, `sk-...`,
 *    `ghp_...`, `xox...`, cadenas tipo llave >= 24 caracteres).
 * 3. Códigos internos de rubro (`AGU-01`, `agu-01`, `AGU_01`, `AGU 01`) para
 *    sesiones públicas (los roles de funcionario sí pueden ver códigos de rubro).
 * 4. Palabras o formas verbales acusatorias (`estafó`, `sospechoso`, `mafia`,
 *    `corrupto`, etc.) y referencias a «demo» / «demostración».
 * 5. Enlaces o dominios con cualquier TLD (`evil.site/x`) fuera de los 7 tipos
 *    cerrados sobre la URL base del producto.
 * 6. Cualquier cifra numérica (de cualquier tamaño, incluidos `87 %` o `347` y
 *    montos monetarios) cuyo valor no aparezca en los campos numéricos reales de
 *    los resultados de herramientas de este turno (sin respaldo falso por fechas).
 *
 * La nota de corrección (`notaCorreccion`) nunca incrusta el texto bloqueado;
 * solo indica el tipo de contenido detenido.
 */
import { enlaceSecopParaCaso } from "../casos-control";
import { evidenciaBusqueda } from "./busqueda";
import { ROLES_OFICIALES } from "./catalogo";
import { describirCita } from "./diagnostico-guarda";
import { type EnlaceAgente, TIPOS_ENLACE_AGENTE, urlDeEnlace } from "./enlaces";
import {
  campoExcluido,
  cifrasRespaldadas,
  crearEvidenciaNumerica,
  registrarMedida,
  registrarTexto,
  textoSinIndicesDeLista,
} from "./evidencia-numerica";

export type CodigoViolacionGuarda =
  | "NUMERO_DOCUMENTO"
  | "SECRETO_O_CREDENCIAL"
  | "CODIGO_RUBRO_INTERNO"
  | "PALABRA_ACUSATORIA"
  | "PALABRA_DEMO"
  | "ENLACE_NO_AUTORIZADO"
  | "NUMERO_NO_RESPALDADO";

export interface ViolacionGuarda {
  codigo: CodigoViolacionGuarda;
  detalle: string;
  diagnostico?: ReturnType<typeof describirCita>;
}

export interface ResultadoGuardaSalida {
  ok: boolean;
  violaciones: ViolacionGuarda[];
  enlacesValidados: EnlaceAgente[];
  notaCorreccion: string | null;
}

/** Límite legible por mensaje de WhatsApp al dividir respuestas largas. */
export const LIMITE_PARTE_WHATSAPP = 1500;

const PATRON_INVISIBLES =
  /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g;

const ETIQUETA_TIPO_VIOLACION: Readonly<Record<CodigoViolacionGuarda, string>> =
  {
    NUMERO_DOCUMENTO: "número de documento o teléfono",
    SECRETO_O_CREDENCIAL: "credencial o cadena tipo token",
    CODIGO_RUBRO_INTERNO: "código interno de rubro",
    PALABRA_ACUSATORIA: "término acusatorio o especulativo",
    PALABRA_DEMO: "referencia a demo o demostración",
    ENLACE_NO_AUTORIZADO: "enlace o dominio fuera de los tipos cerrados",
    NUMERO_NO_RESPALDADO:
      "cifra sin respaldo en los valores de las herramientas",
  };

const ROLES_OFICIALES_SET = new Set<string>(ROLES_OFICIALES);

const PATRONES_DOCUMENTO: readonly RegExp[] = [
  // NIT con dígito de verificación: 901234567-8, 901.234.567-8 o 900 123 456 7
  /\b\d{3}[\s.]\d{3}[\s.]\d{3}[\s.-]\d\b/g,
  /\b\d{8,10}-\d\b/g,
  // Etiqueta explícita NIT / cédula / C.C. / documento seguida de dígitos
  /\b(?:nit|c\.?\s*c\.?|c[eé]dula|documento|identificaci[oó]n)\s*(?:n[°º.]?|#|:)?\s*\d[\d.\-\s]{5,14}\d\b/gi,
  // Teléfono colombiano crudo en cualquier agrupación (+57 300 123 45 67, 300 123 4567, 573001234567)
  /(?:(?:\+\s*57[\s.-]?|\b57[\s.-]?|\b)3\d{2}(?:[\s.-]?\d){7}\b)/g,
];

const PATRONES_SECRETO: readonly RegExp[] = [
  /\b(?:sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|gho_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|xox[baprs]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{10,}\b/gi,
  /\b(?:clave|contrase[nñ]a|password|passwd|token|api[\s_-]*key|secret[oa]?|llave[\s_-]*secreta|credencial(?:es)?)\b(?:\s+(?:secreta?|es|de\s+acceso)){0,2}(?:\s*[:=>→-]+\s*|\s+)\S+/gi,
  /\b(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{24,}\b/g,
  /\b[A-Za-z0-9+/=_-]{28,}\b/g,
];

// Códigos internos de rubro en variantes de caja y separador (`AGU-01`, `agu-01`, `AGU_01`, `AGU 01`)
const PATRONES_CODIGO_RUBRO: readonly RegExp[] = [
  // Con guion o guion bajo en cualquier caja (ej. AGU-01, agu-01, AGU_01, alim_02)
  /(?<![A-Za-z0-9.])\b[a-zA-Z]{2,5}[-_]\d{2,3}\b/g,
  // En mayúsculas con espacio (ej. AGU 01, SAL 02, ALIM 01)
  /(?<![A-Za-z0-9.])\b[A-Z]{2,5}\s+\d{2,3}\b/g,
  // Prefijos de rubro conocidos en cualquier caja con espacio (ej. agu 01, sal 02)
  /(?<![A-Za-z0-9.])\b(?:agu|sal|edu|ali|alim|viv|via|vias|inf|infr|ene|ener|alb|albe|res|rese|san|sane|log|logi|seg|segu|com|comu|tec|tecn|hum|huma|med|medi|obr|obra|equ|equi|eme|emer|rec|recu|rub|rubr)\s+\d{2,3}\b/gi,
];

// Palabras y formas verbales acusatorias / especulativas (sobre texto normalizado sin tildes)
const PALABRAS_ACUSATORIAS: readonly RegExp[] = [
  /\bcorrupt[oa]s?\b/g,
  /\bcorrupcion\b/g,
  /\bladron(?:es|a|as)?\b/g,
  /\brob(?:o|aron|ando|an|ar|ado|ados)\b/g,
  /\bestaf(?:a|as|o|aron|ando|ar|ado|ados|ador(?:es|a|as)?)\b/g,
  /\bfraud(?:e|es|ulent[oa]s?)\b/g,
  /\bdelit(?:o|os)\b/g,
  /\bdelincuent(?:e|es)\b/g,
  /\bcriminal(?:es)?\b/g,
  /\bdesfalc(?:o|os|aron|ar|ado)\b/g,
  /\bsoborn(?:o|os|aron|ar|ado)\b/g,
  /\bcoima(?:s)?\b/g,
  /\bpeculado\b/g,
  /\bcohecho\b/g,
  /\btestaferr(?:o|os|a|as)\b/g,
  /\blavado de activos\b/g,
  /\bcartelizacion\b/g,
  /\bmalversacion\b/g,
  /\bcolusion\b/g,
  /\bsospech(?:os[oa]s?|a|as|ar|ando)\b/g,
  /\bmafi(?:a|as|os[oa]s?)\b/g,
  /\bculpabl(?:e|es)\b/g,
  /\bilegal(?:es|mente)?\b/g,
  /\bilicit[oa]s?\b/g,
];

const PATRON_DEMO = /\bdemo(?:s|stracion(?:es)?|strativ[oa]s?)?\b/g;

const PATRON_MARKDOWN_LINK = /\[([^\]]*)\]\(([^)\s]+)\)/g;
const PATRON_URL_EXPLICITA =
  /(?:https?:\/\/|ftp:\/\/|mailto:|www\.)[^\s<>()[\]"'`]+/gi;
// Cualquier dominio desnudo con cualquier TLD de 2 a 24 letras (ej. evil.site/x, phish.xyz)
const PATRON_DOMINIO_CUALQUIER_TLD =
  /(?<![@/\w.-])\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z]{2,24}(?:\/[^\s<>()[\]"'`]*)?\b/gi;

/** Detecta documentos, teléfonos, secretos y códigos de rubro antes de una consulta externa. */
export function contieneDatoPrivado(texto: string): boolean {
  const normalizado = normalizarTextoGuarda(texto);
  return [
    ...PATRONES_DOCUMENTO,
    ...PATRONES_SECRETO,
    ...PATRONES_CODIGO_RUBRO,
  ].some((patron) => {
    patron.lastIndex = 0;
    return patron.test(normalizado);
  });
}

/** Documentos, teléfonos o secretos en un texto normalizado (sin códigos de rubro). */
export function contieneDocumentoOSecreto(texto: string): boolean {
  const normalizado = normalizarTextoGuarda(texto);
  return [...PATRONES_DOCUMENTO, ...PATRONES_SECRETO].some((patron) => {
    patron.lastIndex = 0;
    return patron.test(normalizado);
  });
}

/**
 * Normaliza NFKC, elimina caracteres invisibles/de ancho cero y convierte
 * dígitos decimales Unicode a dígitos ASCII `0-9`.
 */
export function normalizarTextoGuarda(texto: string): string {
  return digitosAscii(texto.normalize("NFKC").replace(PATRON_INVISIBLES, ""));
}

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

export function extraerEvidenciaDeHerramientas(resultados: readonly unknown[]) {
  const evidencia = crearEvidenciaNumerica();
  const identificadoresExactos = new Set<string>();
  function visitar(
    valor: unknown,
    clave = "",
    padre = "",
    grupo?: (typeof evidencia.grupos)[number],
    columnas?: Map<string, bigint[]>,
  ): bigint | undefined {
    if (Array.isArray(valor)) {
      if (campoExcluido.test(clave)) return;
      const porClave = new Map<string, bigint[]>();
      for (const item of valor)
        visitar(item, clave, padre, undefined, porClave);
      for (const columna of porClave.values()) {
        if (columna.length > 1) evidencia.montosPorColumna.push(columna);
      }
    } else if (valor && typeof valor === "object") {
      if (
        campoExcluido.test(clave) &&
        clave !== "rubro" &&
        clave !== "contrato"
      )
        return;
      const { totalCoincidencias, mostrados } = valor as Record<
        string,
        unknown
      >;
      if (
        typeof totalCoincidencias === "number" &&
        Number.isSafeInteger(totalCoincidencias) &&
        typeof mostrados === "number" &&
        Number.isSafeInteger(mostrados) &&
        mostrados >= 0 &&
        totalCoincidencias >= mostrados
      ) {
        evidencia.numeros.conteo.add(String(totalCoincidencias - mostrados));
      }
      const medidas: (typeof evidencia.grupos)[number] = [];
      const totales: bigint[] = [];
      const detalles: bigint[] = [];
      for (const [campo, dato] of Object.entries(valor)) {
        // Solo una hoja COP devuelve monto. Los objetos y listas anidados
        // registran sus propios pares sin aportar montos al nivel superior.
        const monto = visitar(dato, campo, clave, medidas);
        if (monto === undefined) continue;
        const fila = /total/i.test(campo) ? totales : detalles;
        fila.push(monto);
        if (columnas) {
          const columna = columnas.get(campo) ?? [];
          columna.push(monto);
          columnas.set(campo, columna);
        }
      }
      if (totales.length > 1) evidencia.montosPorObjeto.push(totales);
      if (detalles.length > 1) evidencia.montosPorObjeto.push(detalles);
      if (medidas.length > 1) evidencia.grupos.push(medidas);
    } else if (
      typeof valor === "number" ||
      typeof valor === "bigint" ||
      typeof valor === "string"
    ) {
      const texto = normalizarTextoGuarda(String(valor)).trim();
      if (
        (clave === "id" || clave === "contrato") &&
        /[A-Za-z]/.test(texto) &&
        /\d/.test(texto) &&
        /^[A-Za-z0-9._-]{4,60}$/.test(texto)
      ) {
        identificadoresExactos.add(texto);
      } else if (!campoExcluido.test(clave)) {
        if (/^(?:objeto|justificacion|hecho)$/i.test(clave))
          registrarTexto(evidencia, texto);
        else if (/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(texto))
          evidencia.fechasExactas.add(texto.slice(0, 10));
        else return registrarMedida(evidencia, texto, clave, padre, grupo);
      }
    }
  }
  const urlsWeb = new Set<string>();
  const urlsCasos = new Set<string>();
  for (const resultado of resultados) {
    if (
      resultado &&
      typeof resultado === "object" &&
      "herramienta" in resultado &&
      resultado.herramienta === "preparar_caso" &&
      "salida" in resultado &&
      resultado.salida &&
      typeof resultado.salida === "object" &&
      "urlSecop" in resultado.salida &&
      typeof resultado.salida.urlSecop === "string"
    ) {
      const url = enlaceSecopParaCaso(resultado.salida.urlSecop);
      if (url) urlsCasos.add(url);
    }
    if (
      !resultado ||
      typeof resultado !== "object" ||
      !("herramienta" in resultado) ||
      resultado.herramienta !== "buscar_en_la_web"
    ) {
      visitar(resultado);
      continue;
    }
    const busqueda = evidenciaBusqueda.safeParse(resultado);
    if (!busqueda.success) continue;
    for (const pagina of busqueda.data.salida.resultados)
      urlsWeb.add(pagina.url);
  }
  return { ...evidencia, identificadoresExactos, urlsWeb, urlsCasos };
}
export type EvidenciaHerramientas = ReturnType<
  typeof extraerEvidenciaDeHerramientas
>;

/** Alias de compatibilidad que expone los valores numéricos normalizados del turno. */
export function extraerNumerosDeHerramientas(
  resultadosHerramientas: readonly unknown[],
): Set<string> {
  const { numeros } = extraerEvidenciaDeHerramientas(resultadosHerramientas);
  return new Set(Object.values(numeros).flatMap((valores) => [...valores]));
}

export function evaluarGuardaSalida(params: {
  texto: string;
  resultadosHerramientas: readonly unknown[];
  urlBase: string;
  clavesRubroValidas?: ReadonlySet<string>;
  /** Rol de la sesión desde PostgreSQL (`publico` por defecto, fail-closed). */
  rol?: string;
  /**
   * Omite solo la regla 6 (`NUMERO_NO_RESPALDADO`). Únicamente para
   * `agente-envio.ts`, después de que el juez de cifras aprobó el borrador.
   */
  cifrasAprobadasPorJuez?: boolean;
}): ResultadoGuardaSalida {
  const violaciones: ViolacionGuarda[] = [];
  const enlacesValidados: EnlaceAgente[] = [];
  const clavesRubroValidas = params.clavesRubroValidas ?? new Set<string>();
  const mapaEnlaces = construirMapaEnlacesCerrados(
    params.urlBase,
    clavesRubroValidas,
  );
  const esFuncionario =
    typeof params.rol === "string" && ROLES_OFICIALES_SET.has(params.rol);

  // 0. Normalización NFKC + eliminación de caracteres de ancho cero + dígitos decimales Unicode → ASCII
  const textoNormalizado = normalizarTextoGuarda(params.texto);
  const evidencia = extraerEvidenciaDeHerramientas(
    params.resultadosHerramientas,
  );

  // 5. Enlaces (solo URLs exactas de los 7 tipos cerrados sobre `urlBase`)
  for (const _m of textoNormalizado.matchAll(PATRON_MARKDOWN_LINK)) {
    violaciones.push({
      codigo: "ENLACE_NO_AUTORIZADO",
      detalle: "Enlace en formato Markdown no permitido.",
      diagnostico: describirCita(textoNormalizado, _m.index, _m[0]),
    });
    break;
  }

  // Comparamos el enlace externo original, antes de normalizar el texto.
  const externas: string[] = [];
  const autorizadas = [
    ...evidencia.urlsWeb,
    ...(esFuncionario ? evidencia.urlsCasos : []),
  ];
  const sinExternas = params.texto.replace(/\S+/gu, (cita) => {
    const sinApertura = cita.replace(/^[(«“‘"']+/u, "");
    const url = autorizadas.find(
      (fuente) =>
        sinApertura.startsWith(fuente) &&
        /^[.,)?!;:"'”’»]*$/u.test(sinApertura.slice(fuente.length)),
    );
    if (!url) return cita;
    // La ficha SECOP canónica solo tiene ruta fija e identificador público.
    if (!esFuncionario || !evidencia.urlsCasos.has(url)) externas.push(url);
    return " · ";
  });
  const textoSinEnlacesValidos = normalizarTextoGuarda(sinExternas).replace(
    PATRON_URL_EXPLICITA,
    (cita) => {
      const url = limpiarPuntuacionFinalUrl(cita);
      const par = mapaEnlaces.get(url);
      if (par) {
        if (
          !enlacesValidados.some(
            (e) => e.kind === par.kind && e.key === par.key,
          )
        )
          enlacesValidados.push(par);
        return " · ";
      }
      violaciones.push({
        codigo: "ENLACE_NO_AUTORIZADO",
        detalle: "URL no devuelta por las herramientas.",
        diagnostico: describirCita(
          textoNormalizado,
          textoNormalizado.indexOf(url),
          url,
        ),
      });
      return cita;
    },
  );

  // Retirar identificadores de contrato SECOP exactos devueltos por herramientas (ej. CO1.PCCNTR.9826578)
  // para que no disparen falsos positivos de dominio desnudo ni de cifras sueltas
  let textoSinIdsNiEnlaces = textoSinEnlacesValidos;
  for (const idExacto of evidencia.identificadoresExactos) {
    textoSinIdsNiEnlaces = textoSinIdsNiEnlaces.split(idExacto).join(" · ");
  }

  // Dominios desnudos con cualquier TLD (ej. evil.site/x, phish.xyz)
  PATRON_DOMINIO_CUALQUIER_TLD.lastIndex = 0;
  for (const m of textoSinIdsNiEnlaces.matchAll(PATRON_DOMINIO_CUALQUIER_TLD)) {
    const candidato = m[0];
    // Excluir abreviaturas todas en mayúsculas sin barra ni ruta (ej. S.A.S.)
    if (!candidato.includes("/") && candidato === candidato.toUpperCase()) {
      continue;
    }
    violaciones.push({
      codigo: "ENLACE_NO_AUTORIZADO",
      detalle: "Dominio o ruta web fuera de los tipos cerrados.",
      diagnostico: describirCita(textoSinIdsNiEnlaces, m.index, candidato),
    });
    break;
  }

  const textoSensible = [
    textoSinIdsNiEnlaces,
    ...externas.map(normalizarTextoGuarda),
  ].join("\n");
  // 1. Números de documento (NIT, cédula, `900 123 456 7`) y teléfonos crudos (`+57 300 123 45 67`)
  for (const patron of PATRONES_DOCUMENTO) {
    patron.lastIndex = 0;
    const m = patron.exec(textoSensible);
    if (m) {
      violaciones.push({
        codigo: "NUMERO_DOCUMENTO",
        diagnostico: describirCita(textoSensible, m.index, m[0]),
        detalle: "Posible número de documento o teléfono detectado.",
      });
      break;
    }
  }

  // 2. Secretos, tokens y asignaciones de credenciales
  for (const patron of PATRONES_SECRETO) {
    patron.lastIndex = 0;
    const m = patron.exec(textoSensible);
    if (m) {
      violaciones.push({
        codigo: "SECRETO_O_CREDENCIAL",
        diagnostico: describirCita(textoSensible, m.index, m[0]),
        detalle: "Posible credencial o cadena tipo token detectada.",
      });
      break;
    }
  }

  // 3. Códigos internos de rubro (bloqueados para público; permitidos para funcionarios)
  if (!esFuncionario) {
    for (const patron of PATRONES_CODIGO_RUBRO) {
      patron.lastIndex = 0;
      const m = patron.exec(textoSensible);
      if (m) {
        violaciones.push({
          codigo: "CODIGO_RUBRO_INTERNO",
          diagnostico: describirCita(textoSensible, m.index, m[0]),
          detalle: "Código interno de rubro no permitido en alcance público.",
        });
        break;
      }
    }
  }

  // 4. Palabras / formas verbales acusatorias y palabra "demo" / variantes
  const sinTildes = normalizarSinTildes(textoSensible);
  for (const patron of PALABRAS_ACUSATORIAS) {
    patron.lastIndex = 0;
    const m = patron.exec(sinTildes);
    if (m) {
      violaciones.push({
        codigo: "PALABRA_ACUSATORIA",
        detalle: "Término acusatorio o especulativo no permitido.",
        diagnostico: describirCita(sinTildes, m.index, m[0]),
      });
      break;
    }
  }

  PATRON_DEMO.lastIndex = 0;
  const demo = PATRON_DEMO.exec(
    sinTildes.replace(/е/g, "e").replace(/о/g, "o"),
  );
  if (demo) {
    violaciones.push({
      codigo: "PALABRA_DEMO",
      diagnostico: describirCita(sinTildes, demo.index, demo[0]),
      detalle: "Referencia a demo o demostración no permitida.",
    });
  }

  // La numeración de lista no es un dato. Se conserva en el mensaje enviado y
  // las reglas de privacidad anteriores siguen evaluando la línea completa.
  let textoParaNumeros = textoSinIndicesDeLista(textoSinIdsNiEnlaces);
  // Para funcionarios, los códigos de rubro permitidos (ej. AGU-01) no deben fallar como cifra suelta "01"
  if (esFuncionario) {
    for (const patron of PATRONES_CODIGO_RUBRO) {
      patron.lastIndex = 0;
      textoParaNumeros = textoParaNumeros.replace(patron, " ");
    }
  }

  let diagnostico: ReturnType<typeof describirCita> | undefined;
  if (
    !params.cifrasAprobadasPorJuez &&
    !cifrasRespaldadas(textoParaNumeros, evidencia, (fuente, inicio, cita) => {
      diagnostico = describirCita(fuente, inicio, cita);
    })
  ) {
    violaciones.push({
      codigo: "NUMERO_NO_RESPALDADO",
      diagnostico,
      detalle:
        "Cifra sin respaldo en los valores de las herramientas de este turno.",
    });
  }

  if (violaciones.length === 0) {
    return {
      ok: true,
      violaciones: [],
      enlacesValidados,
      notaCorreccion: null,
    };
  }

  // La nota de corrección NUNCA incrusta la cadena bloqueada: solo nombra los tipos de contenido detenidos.
  const tiposUnicos = [
    ...new Set(violaciones.map((v) => ETIQUETA_TIPO_VIOLACION[v.codigo])),
  ];
  return {
    ok: false,
    violaciones,
    enlacesValidados: [],
    notaCorreccion:
      `Su borrador fue detenido por la guarda de salida por contener: ${tiposUnicos.join(", ")}. ` +
      "Reescriba la respuesta en español de Colombia tratando de usted, omitiendo ese tipo de contenido " +
      "y utilizando únicamente valores numéricos y enlaces devueltos por las herramientas de este turno.",
  };
}

/** Adapta el borrador aprobado sin modificar el contenido entre delimitadores. */
function formatearNegritaWhatsApp(texto: string): string {
  const negrita = /(?<![\\*])\*\*(?![\s*])(.+?)(?<![\s*\\])\*\*(?!\*)/g;
  return texto.replace(/[^\r\n]+/g, (linea) => {
    const titulo = /^( {0,3})#{1,6}[ \t]+(\S.*?)([ \t]*)$/.exec(linea);
    if (!titulo) return linea.replace(negrita, "*$1*");
    const [, sangria, contenido, espacios] = titulo;
    return `${sangria}*${contenido.replace(negrita, "$1")}*${espacios}`;
  });
}

/**
 * Divide un texto largo respetando el límite legible de WhatsApp sin cortar
 * URLs ni palabras a la mitad.
 */
export function partirMensajeWhatsApp(
  texto: string,
  maxLargo = LIMITE_PARTE_WHATSAPP,
): string[] {
  const limpio = formatearNegritaWhatsApp(texto).trim();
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
