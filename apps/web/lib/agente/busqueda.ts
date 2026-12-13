import { z } from "zod";

const urlWeb = z.url({ protocol: /^https?$/ }).refine((valor) => {
  if (!/^https?:\/\//i.test(valor) || !URL.canParse(valor)) return false;
  const url = new URL(valor);
  return !url.username && !url.password && !/[\p{Cc}\p{Cf}\s]/u.test(valor);
});
// Las palabras pueden llevar puntuación, pero un dominio o una secuencia
// larga de dígitos separados no son términos de búsqueda públicos.
const caracteresConsulta = /^[\p{L}\p{Nd} .,'"%()-]+$/u;
const dominio = /[\p{L}\p{Nd}-]+\.[\p{L}]{2,}(?![\p{L}\p{Nd}])/u;
export const solicitudBusqueda = z.strictObject({
  consulta: z
    .string()
    .regex(caracteresConsulta)
    .trim()
    .min(3)
    .max(200)
    .refine(
      (texto) =>
        !dominio.test(texto) &&
        !/\p{Nd}{5}/u.test(texto.replace(/[^\p{L}\p{Nd}]/gu, "")),
    ),
});

export const evidenciaBusqueda = z.object({
  herramienta: z.literal("buscar_en_la_web"),
  salida: z.object({
    consultadoEn: z.iso.datetime(),
    resultados: z
      .array(z.object({ url: urlWeb, fragmento: z.string().max(600) }))
      .max(5),
  }),
});

const pagina = z.object({
  url: urlWeb,
  title: z.string().nullish(),
  description: z.string().nullish(),
});
const busqueda = z.object({ web: z.array(z.unknown()) });
function limpio(texto: string, limite: number) {
  const limpio = texto.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim();
  if (limpio.length <= limite) return limpio;
  return limpio.slice(0, limite).replace(/\S*$/u, "").trimEnd();
}

function resultado(
  url: string,
  titulo?: string | null,
  fragmento?: string | null,
) {
  const dominio = new URL(url).hostname;
  return {
    titulo: limpio(titulo || dominio, 200),
    url,
    dominio,
    fragmento: limpio(fragmento ?? "", 600),
  };
}

export class ErrorBusqueda extends Error {
  constructor(
    readonly codigo: string,
    readonly status: number,
  ) {
    super(codigo);
  }
}

export async function buscarEnWeb(
  { consulta }: z.infer<typeof solicitudBusqueda>,
  clave = process.env.FIRECRAWL_API_KEY,
  solicitar: (url: string, opciones: RequestInit) => Promise<Response> = fetch,
  timeoutMs = 15_000,
) {
  if (!clave?.trim()) throw new ErrorBusqueda("BUSQUEDA_NO_CONFIGURADA", 503);
  try {
    const respuesta = await solicitar("https://api.firecrawl.dev/v2/search", {
      method: "POST",
      headers: {
        authorization: `Bearer ${clave}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ query: consulta, limit: 5 }),
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
      cache: "no-store",
    });
    if (respuesta.status === 429)
      throw new ErrorBusqueda("BUSQUEDA_LIMITE", 429);
    if (!respuesta.ok) throw new Error();
    const cuerpo = await respuesta.json();
    if (cuerpo.success !== true) throw new Error();
    const resultados = busqueda
      .parse(cuerpo.data)
      .web.flatMap((item) => {
        const fila = pagina.safeParse(item);
        return fila.success
          ? [resultado(fila.data.url, fila.data.title, fila.data.description)]
          : [];
      })
      .slice(0, 5);
    return { resultados, consultadoEn: new Date().toISOString() };
  } catch (error) {
    if (error instanceof ErrorBusqueda) throw error;
    throw new ErrorBusqueda("BUSQUEDA_NO_DISPONIBLE", 502);
  }
}
