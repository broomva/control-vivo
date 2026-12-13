import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { construirCabeceras, urlBaseControlVivo } from "../lib/cliente";
import { estadoAgente } from "../lib/estado";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import { reservarBusqueda } from "../lib/turno-herramientas";

export const herramientaBuscarEnLaWeb = defineTool({
  description:
    "Busca precios y contexto público externo. Con url lee una sola página HTTPS. Devuelve fuentes y fecha de consulta.",
  inputSchema: z.object({
    consulta: z.string().trim().min(3).max(200),
    url: z.url({ protocol: /^https$/ }).optional(),
  }),
  async execute(input) {
    reservarBusqueda((fn) => estadoAgente.update(fn));
    const auth = construirCabeceras(process.env, true);
    if (!auth.ok) throw new Error(auth.error.codigo);
    const respuesta = await fetch(`${urlBaseControlVivo()}/api/agente/buscar`, {
      method: "POST",
      headers: auth.cabeceras,
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
    });
    if (!respuesta.ok) throw new Error(`BUSQUEDA_HTTP_${respuesta.status}`);
    return respuesta.json();
  },
});

export default defineDynamic((ctx) =>
  herramientaPermitidaParaAlcance(
    "buscar_en_la_web",
    resolverAlcanceSesion(ctx.session.auth.current, ctx.session.schedule),
    ctx.session.schedule !== undefined,
  )
    ? herramientaBuscarEnLaWeb
    : null,
);
