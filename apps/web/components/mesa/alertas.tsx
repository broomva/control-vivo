import { InsigniaNivel } from "@/components/nivel";
import { RutasControl } from "@/components/rutas-control";
import { type ContratoSecop, enlacePublico } from "@/lib/atlas/sismo";
import { formatearCop, formatearFecha } from "@/lib/formato";
import type { AlertaFila } from "@/lib/lecturas";
import { CONDICIONES, codigoConocido } from "@/lib/vista";
import { nombreVisible } from "./indicadores";

// La inscripción se reconstruye con el corte. Un dato ausente en ese corte
// no permite afirmar que la empresa omitió declararlo o carece de experiencia.
const motivos = new Map([
  [
    "PROVEEDOR_ACTIVIDAD_AJENA",
    "La regla no encontró afinidad entre la actividad registrada y el rubro estimado.",
  ],
  [
    "PROVEEDOR_EN_REVISION",
    "El motor apartó el cupo mientras se verifica el registro del proveedor.",
  ],
  [
    "PROVEEDOR_SOBRE_MAXIMO",
    "La asignación superaría el tope acumulado por proveedor de la simulación.",
  ],
  [
    "SIN_BENEFICIARIOS_FINALES",
    "El corte público no identifica a los beneficiarios finales.",
  ],
  [
    "SIN_EXPERIENCIA",
    "En el corte no hay contratos anteriores de este proveedor al momento de su inscripción.",
  ],
  [
    "EMPRESA_RECIENTE",
    "La matrícula usada en la simulación tenía menos de un año al ejecutar el control.",
  ],
]);

const montos = {
  montoCop: "Monto",
  facturadoCop: "Total facturado",
  asignadoCop: "Monto asignado",
  diferenciaCop: "Diferencia",
  disponibleCop: "Saldo disponible",
  faltanteCop: "Faltante",
  sinRespaldoCop: "Sin respaldo",
  precioUnitarioCop: "Precio unitario",
  montoMaximoCop: "Monto máximo",
  topeCop: "Tope",
  usadoCop: "Monto utilizado",
};

function mensajeParaSolicitud(mensaje: string) {
  // Las notas admiten texto libre. Conservamos las frases utilizables, sin
  // copiar señalamientos ni confundir identificadores personales con montos.
  return mensaje
    .split(/(?<=[.!?])\s+|[;\n]+/u)
    .filter(
      (frase) =>
        !/irregular|sospechos|fraud|corrup|delit|delincuen|\brob[oó]\b|malvers|soborn/i.test(
          frase,
        ),
    )
    .map((frase) => {
      // Las fechas y los montos con unidad delimitan los fragmentos que se revisan.
      const partes = frase.split(
        /(\b\d{4}-\d{2}-\d{2}\b|\b\d{2}\/\d{2}\/\d{4}\b|(?:\$|\bCOP\s+)\s*\d+(?:[.,]\d+)*|\b\d+(?:[.,]\d+)*\s*(?:pesos|COP)\b)/gi,
      );
      return partes
        .map((parte, i) =>
          i % 2
            ? parte
            : parte.replace(
                /((?:c[ée]dula|documento|identificaci[óo]n|\bNIT\b|\bC\.?\s*C\.?)\D{0,24})\d+(?:[. -]\d+)*|\d(?:[. -]*\d){5,}/gi,
                (_, etiqueta: string | undefined) =>
                  `${etiqueta ?? ""}[número omitido]`,
              ),
        )
        .join("");
    })
    .join(" ")
    .trim();
}

export function solicitudDeMesa(
  alerta: Pick<AlertaFila, "mensaje" | "codigo" | "datos">,
  contrato: ContratoSecop | undefined,
  reproduccion: boolean,
) {
  const codigo = codigoConocido(alerta.codigo) ?? "";
  const condicion = CONDICIONES[codigo];
  const motivo = reproduccion ? motivos.get(codigo) : undefined;
  const mensaje = motivo ?? mensajeParaSolicitud(alerta.mensaje);
  const hechos = [
    mensaje,
    !motivo && condicion ? `Condición de la regla: ${condicion}.` : "",
  ].filter(Boolean);
  for (const [clave, etiqueta] of Object.entries(montos)) {
    const valor = alerta.datos[clave];
    if (
      (typeof valor === "string" && /^-?\d+$/.test(valor)) ||
      (typeof valor === "number" && Number.isSafeInteger(valor))
    ) {
      hechos.push(`${etiqueta}: ${formatearCop(String(valor))}.`);
    }
  }
  if (contrato)
    hechos.push(
      `Contrato ${contrato.id}. Valor del contrato: ${formatearCop(contrato.valorCop)}.`,
    );
  return {
    codigo,
    hecho: `${reproduccion ? "En la simulación" : "Registro de la Mesa"}: ${hechos.join(" ") || "se registró una alerta para revisión."}`,
    contrato: contrato && {
      id: contrato.id,
      entidad: contrato.entidad.nombre,
      url: enlacePublico(contrato.url),
    },
  };
}

function Fila({
  alerta,
  contrato,
  reproduccion,
}: {
  alerta: AlertaFila;
  contrato?: ContratoSecop;
  reproduccion: boolean;
}) {
  const url = contrato && enlacePublico(contrato.url);
  const motivo = reproduccion
    ? (motivos.get(alerta.codigo) ?? alerta.mensaje)
    : alerta.mensaje;
  return (
    <li className="grid min-w-0 gap-2 py-5 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-6">
      <div className="grid min-w-0 gap-2 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <InsigniaNivel nivel={alerta.nivel} />
          <time
            dateTime={alerta.creadoEn}
            className="font-mono text-xs text-tinta-suave"
          >
            {formatearFecha(alerta.creadoEn)}
          </time>
        </div>
        {contrato && (
          <h3 className="text-base font-semibold leading-tight">
            {nombreVisible(contrato.proveedor.nombre ?? "") ||
              "Proveedor sin nombre publicado"}
          </h3>
        )}
        <p className="text-[15px]">{motivo}</p>
        <RutasControl {...solicitudDeMesa(alerta, contrato, reproduccion)} />
        {contrato && (
          <p className="text-[13px] text-tinta-suave">
            {nombreVisible(contrato.entidad.nombre) ||
              "Entidad sin nombre publicado"}{" "}
            · {formatearCop(contrato.valorCop)}
          </p>
        )}
      </div>
      {contrato && url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 w-fit flex-wrap items-center gap-x-2 rounded-full border border-linea px-4 text-[13px] font-medium hover:bg-tenue"
        >
          Expediente <span className="font-mono text-xs">{contrato.id}</span>
          <span aria-hidden="true">↗</span>
        </a>
      )}
    </li>
  );
}

export function AlertasPorOrigen({
  alertas,
  expedientes,
  contratos,
}: {
  alertas: AlertaFila[];
  expedientes: Map<string, string>;
  contratos: ContratoSecop[];
}) {
  const porId = new Map(contratos.map((c) => [c.id, c]));
  const grupos = Map.groupBy<string, AlertaFila>(alertas, (a) => {
    if (a.actionId === "proveedor.inscribir") return "registro";
    if (a.actionId?.startsWith("agente.")) return "agente";
    return "motor";
  });
  const secciones = [
    {
      id: "motor",
      nombre: "Motor de reglas",
      texto:
        "Controles sobre las operaciones. Un contrato puede generar varias alertas.",
    },
    {
      id: "registro",
      nombre: "Registro del proveedor",
      texto:
        "La inscripción se revisa una vez por proveedor. El enlace abre el primer contrato que motivó el registro.",
    },
    {
      id: "agente",
      nombre: "Agente",
      texto: "Notas y avisos del agente de la Mesa.",
    },
  ].filter((s) => grupos.has(s.id));
  return (
    <>
      <nav aria-label="Origen de las alertas" className="flex flex-wrap gap-2">
        {secciones.map(({ id, nombre }) => (
          <a
            key={id}
            href={`#${id}`}
            className="inline-flex min-h-11 items-center gap-3 rounded-full border border-linea px-4 text-sm font-medium hover:bg-tenue"
          >
            {nombre}{" "}
            <span className="cifra font-semibold">
              {grupos.get(id)?.length}
            </span>
          </a>
        ))}
      </nav>
      {secciones.map(({ id, nombre, texto }) => (
        <section
          key={id}
          id={id}
          aria-labelledby={`titulo-${id}`}
          className="scroll-mt-5"
        >
          <h2
            id={`titulo-${id}`}
            className="text-2xl font-semibold tracking-tight"
          >
            {nombre}
          </h2>
          <p className="mt-1 mb-4 text-sm text-tinta-suave">{texto}</p>
          <ul className="divide-y divide-linea border-y border-linea">
            {grupos.get(id)?.map((alerta) => (
              <Fila
                key={alerta.id}
                alerta={alerta}
                reproduccion={expedientes.has(alerta.id)}
                contrato={porId.get(expedientes.get(alerta.id) ?? "")}
              />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
