/**
 * Compuerta de cifras con Jev (TypeSafe System One).
 *
 * La regla determinista `NUMERO_NO_RESPALDADO` compara cifras literales con los
 * valores de las herramientas y detiene paráfrasis legítimas («el sismo del 10
 * de agosto», cuya fecha solo viene en un texto del resumen). Cuando esa es la
 * única regla que falla, esta compuerta pregunta a Jev, por cada frase del
 * borrador que contiene una cifra, cómo se relacionan los resultados de las
 * herramientas con ella: `respalda`, `contradice` o `no_dice` (patrón de
 * verificación de citas de TypeSafe). Las preguntas viajan juntas en una sola
 * solicitud y vuelven tipadas, con su confianza.
 *
 * La política vive en código: el borrador pasa solo si TODAS las frases salen
 * `respalda` con confianza ≥ `UMBRAL_CONFIANZA`. Falla cerrado: sin clave, sin
 * frases con cifras, con demasiadas frases, con error o tiempo agotado, el
 * borrador sigue detenido como antes. Privacidad, secretos, enlaces y lenguaje
 * acusatorio siguen deterministas y nunca pasan por aquí.
 *
 * Llama al endpoint HTTP documentado (`POST /v1/systemone`) y valida la
 * respuesta con zod. No usa `@typesafe-ai/sdk` 0.7.0: su lectura del cuerpo
 * falla en Bun (`Body already used`), y las pruebas corren en Bun.
 */
import { z } from "zod";
import { campoExcluido } from "./evidencia-numerica";

/** Confianza mínima de cada `respalda` (punto de partida del recetario de TypeSafe). */
export const UMBRAL_CONFIANZA = 0.8;
/** Máximo de frases con cifras por borrador; más que eso falla cerrado. */
export const MAX_FRASES = 12;
/** Máximo de cifras en todo el borrador; más que eso falla cerrado aunque haya pocas frases. */
export const MAX_CIFRAS = 24;
/** Límite de caracteres de evidencia enviada a Jev. */
export const LIMITE_EVIDENCIA_JUEZ = 60_000;
const MODELO_POR_DEFECTO = "jev-latest";
const URL_SYSTEM_ONE = "https://api.typesafe.ai/v1/systemone";
const TIEMPO_MAXIMO_MS = 8_000;

export const CRITERIOS_RELACION = {
  respalda:
    "Los resultados dan ese valor para la misma magnitud que afirma la frase (el mismo concepto: contratos, municipios, proveedores, monto contratado, facturado o pagado, fecha), ya sea literal (también dentro de textos, filtros o advertencias), como redondeo o cambio de formato fiel, o calculado con aritmética simple y correcta sobre esa magnitud",
  contradice:
    "Los resultados dan otro valor para la misma magnitud que afirma la frase, o la cifra aparece en los resultados pero para una magnitud distinta de la que la frase le atribuye",
  no_dice:
    "Los resultados no traen ningún valor para la magnitud que la frase afirma con esa cifra",
} as const;

export type RelacionCifra = keyof typeof CRITERIOS_RELACION;

const RELACIONES = Object.keys(CRITERIOS_RELACION) as [
  RelacionCifra,
  ...RelacionCifra[],
];

/** Respuesta de `POST /v1/systemone` para preguntas Choice de esta compuerta. */
export const esquemaRespuestaSystemOne = z.object({
  model: z.string(),
  answers: z.record(
    z.string(),
    z.object({
      type: z.literal("choice"),
      choice: z.enum(RELACIONES),
      // Fuera de [0, 1] no es una confianza: una respuesta mal formada no aprueba.
      confidence: z.number().min(0).max(1),
      probabilities: z.record(z.string(), z.number().min(0).max(1)),
    }),
  ),
});

export interface PreguntaChoice {
  type: "choice";
  instructions: string;
  criteria: typeof CRITERIOS_RELACION;
}

export interface VeredictoJuezCifras {
  respaldado: boolean;
  frasesRevisadas: number;
  frasesSinRespaldo: number;
  motivo:
    | "modelo"
    | "sin_clave"
    | "sin_frases"
    | "demasiadas_frases"
    | "demasiadas_cifras"
    | "error";
}

export type JuzgarCifras = (params: {
  texto: string;
  resultadosHerramientas: readonly unknown[];
}) => Promise<VeredictoJuezCifras>;

/**
 * Quita los campos que la regla de cifras nunca acepta como evidencia (NIT,
 * documentos, teléfonos, tokens, códigos; ver `campoExcluido`). Así Jev no
 * puede respaldar un identificador por verlo en un campo excluido.
 */
export function evidenciaSinCamposExcluidos(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(evidenciaSinCamposExcluidos);
  if (valor && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor)
        .filter(([clave]) => !campoExcluido.test(clave))
        .map(([clave, v]) => [clave, evidenciaSinCamposExcluidos(v)]),
    );
  }
  return valor;
}

/** Frases del borrador que contienen al menos un dígito, sin la numeración de lista. */
export function frasesConCifras(texto: string): string[] {
  return (
    texto
      .split(/\n+/)
      .map((linea) => linea.replace(/^\s*(?:[-•*]|\d{1,2}[.)])\s+/, ""))
      // Corta tras «.», «!» o «?» si lo precede una letra, o si sigue una
      // mayúscula: «en 2026. Luego…» también se corta.
      .flatMap((linea) =>
        linea.split(/(?<=\D[.!?])\s+|(?<=[.!?])\s+(?=[¿¡"«(]?\p{Lu})/u),
      )
      .map((frase) => frase.trim())
      .filter((frase) => /\d/.test(frase))
  );
}

/** Cifras (secuencias de dígitos con separadores) en las frases dadas. */
export function contarCifras(frases: readonly string[]): number {
  return frases.reduce(
    (total, frase) => total + (frase.match(/\d+(?:[.,]\d+)*/g)?.length ?? 0),
    0,
  );
}

export function construirPreguntas(
  frases: readonly string[],
): Record<string, PreguntaChoice> {
  return Object.fromEntries(
    frases.map((frase, i) => [
      `frase_${i}`,
      {
        type: "choice",
        instructions: `¿Cómo se relacionan los resultados de herramientas (\`resultados\`) con las cifras de esta frase del borrador: «${frase}»? La numeración de listas no es una cifra.`,
        criteria: CRITERIOS_RELACION,
      },
    ]),
  );
}

export function construirEstado(
  texto: string,
  resultados: readonly unknown[],
): { borrador: string; resultados: unknown } {
  const limpios = evidenciaSinCamposExcluidos(resultados);
  const json = JSON.stringify(limpios);
  return {
    borrador: texto,
    resultados:
      json.length <= LIMITE_EVIDENCIA_JUEZ
        ? limpios
        : `${json.slice(0, LIMITE_EVIDENCIA_JUEZ)}…[recortado]`,
  };
}

/** Política: todas `respalda` y cada una con confianza ≥ umbral. */
export function decidir(
  respuestas: readonly { choice: string; confidence: number }[],
): Pick<VeredictoJuezCifras, "respaldado" | "frasesSinRespaldo"> {
  const sinRespaldo = respuestas.filter(
    (r) => r.choice !== "respalda" || !(r.confidence >= UMBRAL_CONFIANZA),
  ).length;
  return {
    respaldado: respuestas.length > 0 && sinRespaldo === 0,
    frasesSinRespaldo: sinRespaldo,
  };
}

export function crearJuezCifras(opciones: {
  claveApi: string | undefined;
  modelo?: string;
  fetch?: typeof fetch;
  tiempoMaximoMs?: number;
}): JuzgarCifras {
  const modelo = opciones.modelo?.trim() || MODELO_POR_DEFECTO;
  const hacerFetch = opciones.fetch ?? fetch;

  return async ({ texto, resultadosHerramientas }) => {
    const frases = frasesConCifras(texto);
    // `frasesRevisadas` cuenta solo lo que se envió a Jev: 0 si no hubo solicitud.
    const cerrado = (
      motivo: VeredictoJuezCifras["motivo"],
      enviadas = 0,
    ): VeredictoJuezCifras => ({
      respaldado: false,
      frasesRevisadas: enviadas,
      frasesSinRespaldo: frases.length,
      motivo,
    });
    if (!opciones.claveApi) return cerrado("sin_clave");
    if (frases.length === 0) return cerrado("sin_frases");
    if (frases.length > MAX_FRASES) return cerrado("demasiadas_frases");
    if (contarCifras(frases) > MAX_CIFRAS) return cerrado("demasiadas_cifras");
    try {
      const respuesta = await hacerFetch(URL_SYSTEM_ONE, {
        method: "POST",
        headers: {
          authorization: `Bearer ${opciones.claveApi}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          model: modelo,
          state: construirEstado(texto, resultadosHerramientas),
          questions: construirPreguntas(frases),
        }),
        signal: AbortSignal.timeout(
          opciones.tiempoMaximoMs ?? TIEMPO_MAXIMO_MS,
        ),
      });
      if (!respuesta.ok) return cerrado("error", frases.length);
      const leido = esquemaRespuestaSystemOne.safeParse(await respuesta.json());
      if (!leido.success) return cerrado("error", frases.length);
      const respuestas = frases.map((_, i) => leido.data.answers[`frase_${i}`]);
      if (respuestas.some((r) => r === undefined))
        return cerrado("error", frases.length);
      return {
        frasesRevisadas: frases.length,
        ...decidir(respuestas as { choice: string; confidence: number }[]),
        motivo: "modelo",
      };
    } catch {
      return cerrado("error", frases.length);
    }
  };
}

/** Compuerta de producción: clave y modelo desde el entorno del servidor. */
export function juezCifrasDelEntorno(): JuzgarCifras {
  return crearJuezCifras({
    claveApi: process.env.TYPESAFE_API_KEY,
    modelo: process.env.CONTROL_VIVO_JUEZ_MODELO,
  });
}
