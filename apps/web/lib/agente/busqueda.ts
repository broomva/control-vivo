import { z } from "zod";

const urlWeb = z.url({ protocol: /^https?$/ }).refine((valor) => {
  if (!/^https?:\/\//i.test(valor) || !URL.canParse(valor)) return false;
  const url = new URL(valor);
  return !url.username && !url.password && !/[\p{Cc}\p{Cf}\s]/u.test(valor);
});
const urlHttps = urlWeb.refine((valor) => /^https:\/\//i.test(valor));

export const solicitudBusqueda = z.object({
  consulta: z.string().trim().min(3).max(200),
  url: urlHttps.optional(),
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
const lectura = z.object({
  markdown: z.string(),
  metadata: z
    .object({ title: z.string().optional(), sourceURL: urlWeb.optional() })
    .optional(),
});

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
  { consulta, url }: z.infer<typeof solicitudBusqueda>,
  clave = process.env.FIRECRAWL_API_KEY,
  solicitar: (url: string, opciones: RequestInit) => Promise<Response> = fetch,
  timeoutMs = 15_000,
) {
  if (!clave?.trim()) throw new ErrorBusqueda("BUSQUEDA_NO_CONFIGURADA", 503);
  try {
    const respuesta = await solicitar(
      `https://api.firecrawl.dev/v2/${url ? "scrape" : "search"}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${clave}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(
          url
            ? { url, formats: ["markdown"], onlyMainContent: true }
            : { query: consulta, limit: 5 },
        ),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
        cache: "no-store",
      },
    );
    if (respuesta.status === 429)
      throw new ErrorBusqueda("BUSQUEDA_LIMITE", 429);
    if (!respuesta.ok) throw new Error();
    const cuerpo = await respuesta.json();
    if (cuerpo.success !== true) throw new Error();
    if (url) {
      const { metadata, markdown } = lectura.parse(cuerpo.data);
      return {
        resultados: [
          resultado(metadata?.sourceURL ?? url, metadata?.title, markdown),
        ],
        consultadoEn: new Date().toISOString(),
      };
    }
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
