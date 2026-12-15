import { defineDynamic, defineTool } from "eve/tools";
import { entradaCompromisos, operarCompromisos } from "../lib/compromisos";
import { resolverAlcanceSesion } from "../lib/permisos-sesion";
import { conEspacio } from "../lib/personal";
import { temasPermitidos } from "../lib/relevancia";
import { resolverRolWhatsApp } from "../lib/whatsapp";

const herramienta = defineTool({
  description:
    "Gestiona seguimientos privados. Para crear indica tema, motivo sin cifras ni datos sensibles, disparador y vence (ISO con zona, máximo noventa días). evento observa alertas materiales nuevas del tema y contrato exacto opcional. fecha revisa desde la fecha ISO indicada. ambos revisa al primer evento o al llegar la fecha. Por defecto una revisión. Para repetir indica revisiones y, si hay fecha, cadaMinutos. Listar muestra el último resultado aunque no haya aviso. Aplazar requiere id y desde. Cancelar requiere id. Nunca promete entrega ni cambia permisos.",
  inputSchema: entradaCompromisos,
  async execute(input, ctx) {
    try {
      const hash = ctx.session.auth.current?.principalId ?? "";
      const { rol } = resolverRolWhatsApp(hash);
      if (
        input.accion === "crear" &&
        input.tema &&
        !temasPermitidos(
          hash,
          rol,
          process.env.CONTROL_VIVO_WA_INTERESES,
        ).includes(input.tema)
      )
        return { ok: false, mensaje: "Tema fuera del alcance autorizado." };
      return await conEspacio(ctx.session.auth.current, async (e) =>
        operarCompromisos(e, input, Date.now()),
      );
    } catch {
      return {
        ok: false,
        mensaje:
          "No pude confirmar la operación. Consulta los compromisos antes de reintentar.",
      };
    }
  },
});

export default defineDynamic((ctx) =>
  ctx.session.schedule === undefined &&
  resolverAlcanceSesion(ctx.session.auth.current) === "whatsapp_funcionario"
    ? herramienta
    : null,
);
