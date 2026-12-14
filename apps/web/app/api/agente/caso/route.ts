import { conLectura } from "@control-vivo/kernel";
import { z } from "zod";
import { cargarInstantaneaDefault } from "@/lib/agente/datos-publicos";
import { evaluarGuardaSalida } from "@/lib/agente/guarda-salida";
import { expedientesDeAlertas } from "@/lib/alertas-mesa";
import {
  AVISO_CASO,
  idSecopParaCaso,
  prepararCaso,
  textoCaso,
} from "@/lib/casos-control";
import { respuestaError, respuestaJson } from "../../lecturas/compartido";
import { exigirAgente, sinUrlPublica, urlBaseConfigurada } from "../compartido";

const consulta = z.union([
  z.strictObject({
    alerta: z.union([
      z.uuid().transform((id) => id.toLowerCase()),
      z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/),
    ]),
    contrato: z.string().refine(idSecopParaCaso).optional(),
  }),
  z.strictObject({ contrato: z.string().refine(idSecopParaCaso) }),
  z.strictObject({
    destinatarioHash: z.string().regex(/^[a-f0-9]{64}$/),
    respuestaA: z.string().min(1).max(160).optional(),
  }),
]);

interface AlertaLeida {
  id: string;
  codigo: string;
  datos: Record<string, unknown>;
}

export async function GET(solicitud: Request) {
  const acceso = await exigirAgente(solicitud);
  if ("respuesta" in acceso) return acceso.respuesta;
  const urlBase = urlBaseConfigurada();
  if (!urlBase) return sinUrlPublica();
  const parametros = consulta.safeParse(
    Object.fromEntries(new URL(solicitud.url).searchParams),
  );
  if (!parametros.success) {
    return respuestaError(
      "CASO_INVALIDO",
      "Indica una alerta o un contrato SECOP.",
      400,
    );
  }

  const { workspaceId } = acceso;
  const filtro = parametros.data;
  const contratoBuscado = "contrato" in filtro ? filtro.contrato : undefined;
  const expedientes = await expedientesDeAlertas(workspaceId, false);
  const alertas = await conLectura(async (tx) => {
    if ("destinatarioHash" in filtro) {
      const resultado = await tx.query<AlertaLeida>(
        // Sin cita, cuenta solo el último aviso entregado a este destinatario,
        // y solo si ofreció CASO: no se recupera uno anterior. Citando un aviso
        // que se le entregó, la persona eligió la alerta: vale aunque el aviso
        // sea anterior a la oferta de CASO. «Entregado» es una sola marca,
        // actualizado_en: la ventana de veinticuatro horas y cuál aviso es el
        // último se miden con ella, nunca con el inicio del envío.
        `select a.id, a.codigo, a.datos
           from (select m.workspace_id, m.id_proveedor, m.cuerpo_renderizado
                   from agente_mensajes m
                  where m.workspace_id = $1 and m.canal = 'whatsapp'
                    and m.destinatario_hash = $2 and m.rol <> 'publico'
                    and m.estado = 'respondido' and m.id_proveedor like 'proactivo:%'
                    and (($4::text is null and m.actualizado_en >= now() - interval '24 hours')
                         or m.id_salida_proveedor = $4)
                  order by m.actualizado_en desc, m.id desc limit 1) m
           join alertas a on a.workspace_id = m.workspace_id
             and a.id::text = split_part(m.id_proveedor, ':', 2)
          where $4::text is not null or strpos(m.cuerpo_renderizado, $3) > 0`,
        [
          workspaceId,
          filtro.destinatarioHash,
          AVISO_CASO,
          filtro.respuestaA ?? null,
        ],
      );
      return resultado.rows;
    }
    const alerta = "alerta" in filtro ? filtro.alerta : null;
    const ids = contratoBuscado
      ? [...expedientes]
          .filter(([, id]) => id === contratoBuscado)
          .map(([id]) => id)
      : [];
    const resultado = await tx.query<AlertaLeida>(
      `select a.id, a.codigo, a.datos from alertas a
        where a.workspace_id = $1 and a.codigo not in ('AGENTE_NOTA', 'AGENTE_MENSAJE')
          and (($2::text is null and a.estado = 'abierta') or a.id::text = $2 or (a.codigo = $2 and a.estado = 'abierta'))
          and ($3::text is null or a.id::text = any($4::text[])
               or $3 in (a.datos->>'contratoId', a.datos->>'secopId', a.datos->>'referenciaContrato'))
        order by a.creado_en desc, a.id desc limit 2`,
      [workspaceId, alerta, contratoBuscado ?? null, ids],
    );
    return resultado.rows;
  });

  const corte =
    contratoBuscado || alertas.length === 1
      ? await cargarInstantaneaDefault()
      : null;
  const leida = alertas[0];
  const idDeExpediente = leida && expedientes.get(leida.id);
  const id =
    contratoBuscado ??
    idSecopParaCaso(idDeExpediente) ??
    idSecopParaCaso(leida?.datos?.contratoId) ??
    idSecopParaCaso(leida?.datos?.secopId) ??
    idSecopParaCaso(leida?.datos?.referenciaContrato);
  const contrato = id && corte?.contratos.find((c) => c.id === id);
  // La reproducción del corte solo responde a un contrato sin alerta: quien
  // indica una alerta (ID o código) pide una alerta abierta de la Mesa.
  const evaluacion =
    !leida && contratoBuscado && !("alerta" in filtro)
      ? corte?.reproduccion?.contratos.find((c) => c.id === contratoBuscado)
      : undefined;
  const codigos = [...new Set(evaluacion?.alertas ?? [])];

  if (alertas.length > 1) {
    return respuestaError(
      "CASO_AMBIGUO",
      "Hay varias alertas. Indica la alerta concreta del expediente.",
      409,
    );
  }
  if (codigos.length > 1) {
    // Sin alerta en la Mesa no hay una alerta concreta que indicar: el código
    // de regla con contrato pide una alerta abierta.
    return respuestaError(
      "CASO_AMBIGUO",
      "El contrato tiene varias reglas marcadas en el corte público y ninguna alerta abierta en la Mesa. Abre la alerta que corresponda en la Mesa y prepara el caso desde ella.",
      409,
    );
  }
  if (!leida && !codigos[0]) {
    return respuestaError(
      "CASO_NO_ENCONTRADO",
      "No encontré una alerta asociada. Responde citando el aviso, o indica el contrato SECOP o la alerta de la Mesa.",
      404,
    );
  }
  const caso = prepararCaso(
    leida
      ? { ...leida, reproduccion: Boolean(idDeExpediente) }
      : { codigo: codigos[0], reproduccion: true },
    id
      ? {
          id,
          entidad: contrato ? contrato.entidad.nombre : "",
          url: contrato ? contrato.url : undefined,
        }
      : undefined,
  );
  const texto = textoCaso(caso);
  const resultadosHerramientas = [
    { herramienta: "preparar_caso", salida: caso.evidencia },
  ];
  const guarda = evaluarGuardaSalida({
    texto,
    resultadosHerramientas,
    urlBase,
    rol: "auditor",
  });
  if (!guarda.ok) {
    return respuestaError(
      "CASO_REQUIERE_REVISION",
      "El borrador requiere revisión en la Mesa.",
      422,
    );
  }
  return respuestaJson({ texto, aviso: AVISO_CASO, ...caso.evidencia });
}
