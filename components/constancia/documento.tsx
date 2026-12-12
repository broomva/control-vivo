import type { TipoActor } from "@control-vivo/ontology";
import { Etiqueta, InsigniaDecision } from "@/components/nivel";
import {
  type ConstanciaPublica,
  ESTADOS_FRACCION,
  type EventoPublico,
  etiquetasDeVerificacion,
  type Fraccion,
  NIVELES,
  SIN_APORTE_VIGENTE,
} from "@/lib/constancia";
import { formatearCop, formatearFecha } from "@/lib/formato";

const TIPOS: Record<TipoActor, string> = {
  publico: "Entidad pública",
  privado: "Empresa privada",
  ong: "Organización sin ánimo de lucro",
  cooperante: "Cooperación internacional",
};

const CODIGO_FUENTE = "https://github.com/broomva/control-vivo/blob/main";

/** Reglas que el kernel aplica de verdad, cada una con su código fuente. */
const REGLAS = [
  {
    titulo: "Ningún pago sin recibido verificado",
    texto:
      "El giro se bloquea si falta la constancia de recibido o si la factura sigue en revisión, y solo paga la proporción recibida. El recibido no lo registra quien pidió ni quien aprobó la asignación.",
    codigos: [
      "SIN_RECIBIDO",
      "FACTURA_NO_LIBERADA",
      "SEGREGACION_DE_FUNCIONES",
    ],
    archivo: "packages/kernel/src/handlers/compras/entregas.ts",
  },
  {
    titulo: "Todo cambio queda registrado",
    texto:
      "Cada acción confirmada, y cada intento bloqueado, agrega un evento a la espina encadenado por hash con el anterior. Los eventos no se editan ni se borran. Una factura repetida o mayor que lo asignado se detiene antes del pago.",
    codigos: ["FACTURA_DUPLICADA", "FACTURADO_SUPERA_ASIGNADO"],
    archivo: "packages/kernel/src/espina.ts",
  },
  {
    titulo: "Rendición de cuentas a quien aportó",
    texto:
      "Esta constancia se recalcula desde la base y la espina en cada consulta. Su código es la huella de lo que afirma: cambia con cualquier evento o saldo nuevo del aporte, y cualquiera puede verificar si una copia sigue vigente.",
    codigos: [] as string[],
    archivo: "packages/kernel/src/lecturas/constancia.ts",
  },
];

function Seccion({
  numero,
  titulo,
  children,
}: {
  numero: number;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 border-t border-linea pt-6 break-inside-avoid-page">
      <h2 className="flex items-baseline gap-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-tinta-suave">
        <span className="cifra font-mono text-tinta">{numero}.</span>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Monto({
  etiqueta,
  valor,
  fuerte = false,
}: {
  etiqueta: string;
  valor: string;
  fuerte?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[12px] text-tinta-suave">{etiqueta}</dt>
      <dd
        className={`cifra whitespace-nowrap font-semibold ${fuerte ? "text-[22px] tracking-tight" : "text-[15px]"}`}
      >
        {formatearCop(valor)}
      </dd>
    </div>
  );
}

function Eventos({ eventos }: { eventos: EventoPublico[] }) {
  if (eventos.length === 0) {
    return (
      <p className="text-[13px] text-tinta-suave">Sin eventos registrados.</p>
    );
  }
  return (
    <ol className="flex flex-col divide-y divide-linea text-[13px]">
      {eventos.map((evento) => (
        <li
          key={evento.seq}
          className="grid grid-cols-[3.5rem_1fr] gap-x-3 gap-y-1 py-2 sm:grid-cols-[3.5rem_1fr_auto_11rem]"
        >
          <span className="cifra font-mono text-tinta-tenue">
            #{evento.seq}
          </span>
          <span className="font-medium">{evento.accion}</span>
          <span className="col-start-2 sm:col-start-auto">
            <InsigniaDecision decision={evento.decision} />
          </span>
          <span className="col-start-2 flex flex-col sm:col-start-auto sm:items-end">
            <span className="text-tinta-suave">
              {formatearFecha(evento.creadoEn)}
            </span>
            <span
              className="font-mono text-[11px] text-tinta-tenue"
              title={evento.hash}
            >
              {evento.hash.slice(0, 16)}…
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function FraccionFila({ fraccion }: { fraccion: Fraccion }) {
  return (
    <details className="group rounded-ficha bg-tenue/60 px-4 py-3 break-inside-avoid print:bg-transparent print:px-0">
      <summary className="flex cursor-pointer list-none flex-col gap-3 [&::-webkit-details-marker]:hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-[16px] font-semibold tracking-tight">
              {fraccion.rubro}
            </span>
            <span className="text-[13px] text-tinta-suave">
              {fraccion.municipio} · {fraccion.proveedor}
            </span>
          </div>
          <span className="inline-flex h-7 items-center rounded-md border border-tinta px-2.5 text-[12px] font-semibold uppercase tracking-wide">
            {ESTADOS_FRACCION[fraccion.estado]}
          </span>
        </div>
        {fraccion.pendiente ? (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Monto
              etiqueta="Pendiente de aprobación"
              valor={fraccion.asignadoCop}
            />
          </dl>
        ) : (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Monto etiqueta="Asignado" valor={fraccion.asignadoCop} />
            <Monto etiqueta="Facturado" valor={fraccion.facturadoCop} />
            <Monto
              etiqueta="Recibido y verificado"
              valor={fraccion.recibidoCop}
            />
            <Monto etiqueta="Pagado" valor={fraccion.pagadoCop} />
          </dl>
        )}
        {fraccion.enRevisionCop !== "0" ? (
          <p className="text-[13px] text-tinta-suave">
            En revisión:{" "}
            <span className="cifra font-semibold text-tinta">
              {formatearCop(fraccion.enRevisionCop)}
            </span>{" "}
            en facturas retenidas; no cuentan como facturado hasta que se
            liberen.
          </p>
        ) : null}
        <span className="text-[13px] font-medium text-tinta-suave print:hidden">
          <span className="group-open:hidden">
            Ver los {fraccion.eventos.length} eventos ▾
          </span>
          <span className="hidden group-open:inline">Ocultar eventos ▴</span>
        </span>
      </summary>
      <div className="mt-3 flex flex-col gap-2 border-t border-linea pt-3">
        <Eventos eventos={fraccion.eventos} />
      </div>
    </details>
  );
}

export function Documento({
  constancia,
  urlVerificacion,
}: {
  constancia: ConstanciaPublica;
  urlVerificacion: string | null;
}) {
  const { totales } = constancia;
  const nivelActual = NIVELES.findIndex((n) => n.nivel === constancia.nivel);
  return (
    <article className="flex flex-col gap-8 rounded-hoja border border-linea bg-superficie px-6 py-8 shadow-[0_1px_0_rgba(20,18,16,0.04)] sm:px-12 sm:py-12 print:rounded-none print:border-0 print:px-0 print:py-0 print:shadow-none">
      <header className="flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-4 border-double border-tinta pb-5">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold uppercase tracking-[0.16em] text-tinta-suave">
              Control Vivo · {constancia.emergencia}
            </span>
            <h1 className="text-[28px] font-bold leading-tight tracking-tight sm:text-[34px]">
              {constancia.vigente
                ? "Constancia de aporte trazable"
                : "Historial de aporte"}
            </h1>
          </div>
          {constancia.numero ? (
            <dl className="flex flex-col items-start gap-1 sm:items-end">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-tinta-suave">
                Consecutivo
              </dt>
              <dd className="cifra font-mono text-[20px] font-semibold">
                Nº {constancia.numero}
              </dd>
            </dl>
          ) : null}
        </div>
        {constancia.vigente ? null : (
          <div className="flex flex-col gap-1 rounded-ficha border-2 border-bloqueo px-4 py-3 text-[14px]">
            <span className="font-semibold uppercase tracking-wide text-bloqueo">
              {SIN_APORTE_VIGENTE.titulo}: no es una constancia
            </span>
            <span>{SIN_APORTE_VIGENTE.regla}</span>
          </div>
        )}
        <dl className="grid gap-x-8 gap-y-4 text-[14px] sm:grid-cols-2">
          <div className="flex flex-col gap-0.5">
            <dt className="text-[12px] text-tinta-suave">Aportante</dt>
            <dd className="text-[18px] font-semibold tracking-tight">
              {constancia.actor.nombre}
            </dd>
            <dd className="text-tinta-suave">{TIPOS[constancia.actor.tipo]}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-[12px] text-tinta-suave">Emergencia</dt>
            <dd className="font-semibold">{constancia.emergencia}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-[12px] text-tinta-suave">Expedida</dt>
            <dd>{formatearFecha(constancia.emitidaEn)}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-[12px] text-tinta-suave">
              Refleja los eventos hasta
            </dt>
            <dd>
              {constancia.estadoAl
                ? formatearFecha(constancia.estadoAl)
                : "sin eventos"}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Etiqueta>Datos de demostración, ficticios</Etiqueta>
          {etiquetasDeVerificacion(constancia.verificaciones).map((texto) => (
            <Etiqueta key={texto}>{texto}</Etiqueta>
          ))}
        </div>
      </header>

      <Seccion numero={1} titulo="Lo que aportó">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Monto
            etiqueta="Comprometido vigente"
            valor={totales.comprometidoCop}
            fuerte
          />
          <Monto etiqueta="Retirado" valor={totales.retiradoCop} />
        </dl>
        <ul className="flex flex-col divide-y divide-linea border-y border-linea text-[14px]">
          {constancia.compromisos.map((c) => (
            <li key={c.soporteRef} className="flex flex-col gap-1 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="cifra font-semibold">
                  {formatearCop(c.montoCop)}
                </span>
                <span
                  className={`text-[12px] font-semibold uppercase tracking-wide ${c.estado === "retirado" ? "text-bloqueo" : "text-ok"}`}
                >
                  {c.estado === "retirado"
                    ? `Retirado ${c.retiradoEn ? formatearFecha(c.retiradoEn) : ""}`
                    : "Vigente"}
                </span>
              </div>
              <span className="text-tinta-suave">
                Soporte: <span className="font-mono">{c.soporteRef}</span> ·{" "}
                {formatearFecha(c.creadoEn)}
              </span>
              <details className="group">
                <summary className="cursor-pointer list-none text-[13px] font-medium text-tinta-suave print:hidden [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">
                    Ver los {c.eventos.length} eventos ▾
                  </span>
                  <span className="hidden group-open:inline">
                    Ocultar eventos ▴
                  </span>
                </summary>
                <Eventos eventos={c.eventos} />
              </details>
            </li>
          ))}
          {constancia.compromisos.length === 0 ? (
            <li className="py-3 text-tinta-suave">
              Aún no hay compromisos registrados.
            </li>
          ) : null}
        </ul>
      </Seccion>

      <Seccion numero={2} titulo="A dónde llegó">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-[1.5fr_repeat(4,1fr)]">
          <Monto etiqueta="Asignado" valor={totales.asignadoCop} fuerte />
          <Monto etiqueta="Facturado" valor={totales.facturadoCop} />
          <Monto etiqueta="Recibido y verificado" valor={totales.recibidoCop} />
          <Monto etiqueta="Pagado" valor={totales.pagadoCop} />
          <Monto etiqueta="Aún sin asignar" valor={totales.sinAsignarCop} />
        </dl>
        <div className="flex flex-col gap-2 rounded-ficha border border-dashed border-linea px-4 py-3">
          <span className="text-[12px] font-semibold uppercase tracking-wide text-tinta-suave">
            Fuera de lo validado
          </span>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Monto
              etiqueta="Pendiente de aprobación"
              valor={totales.pendienteAprobacionCop}
            />
            <Monto
              etiqueta="Facturas en revisión"
              valor={totales.enRevisionCop}
            />
          </dl>
          <p className="text-[13px] text-tinta-suave">
            Las asignaciones sin aprobar y las facturas retenidas no cuentan
            como asignado ni como facturado, y no avanzan el nivel.
          </p>
        </div>
        {constancia.fracciones.length ? (
          <div className="flex flex-col gap-2.5">
            {constancia.fracciones.map((f) => (
              <FraccionFila key={f.clave} fraccion={f} />
            ))}
          </div>
        ) : (
          <p className="text-[14px] text-tinta-suave">
            Todavía no hay asignaciones a nombre de este aportante.
          </p>
        )}
      </Seccion>

      <Seccion numero={3} titulo="Nivel de trazabilidad">
        {constancia.nivel === "sin_aporte_vigente" ? (
          <div className="flex flex-col gap-1 rounded-ficha border-2 border-tinta px-4 py-3">
            <span className="text-[12px] font-semibold uppercase tracking-wide">
              ● {SIN_APORTE_VIGENTE.titulo}
            </span>
            <span className="text-[13px] leading-snug">
              {SIN_APORTE_VIGENTE.regla}
            </span>
          </div>
        ) : null}
        <ol className="grid gap-2 sm:grid-cols-3">
          {NIVELES.map((n, i) => (
            <li
              key={n.nivel}
              aria-current={i === nivelActual ? "step" : undefined}
              className={`flex flex-col gap-1 rounded-ficha px-4 py-3 ${
                i === nivelActual
                  ? "bg-tinta text-white print:border-2 print:border-tinta print:bg-transparent print:text-tinta"
                  : i < nivelActual
                    ? "bg-tenue text-tinta"
                    : "border border-dashed border-linea text-tinta-tenue"
              }`}
            >
              <span className="text-[12px] font-semibold uppercase tracking-wide">
                {i < nivelActual ? "✓ " : i === nivelActual ? "● " : ""}
                {n.titulo}
              </span>
              <span className="text-[13px] leading-snug opacity-85">
                {n.regla}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-[13px] text-tinta-suave">
          El nivel se calcula con los montos de arriba en cada consulta; nadie
          lo escribe.
        </p>
      </Seccion>

      <Seccion numero={4} titulo="Reglas que este actor aceptó">
        <ol className="flex flex-col gap-4">
          {REGLAS.map((regla, i) => (
            <li key={regla.titulo} className="flex gap-3 text-[14px]">
              <span className="cifra font-mono text-tinta-suave">
                {String.fromCharCode(97 + i)})
              </span>
              <div className="flex flex-col gap-1">
                <span className="font-semibold">{regla.titulo}</span>
                <span className="text-tinta-suave">{regla.texto}</span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                  {regla.codigos.map((codigo) => (
                    <code key={codigo} className="font-mono text-tinta">
                      {codigo}
                    </code>
                  ))}
                  <a
                    href={`${CODIGO_FUENTE}/${regla.archivo}`}
                    className="font-medium underline underline-offset-2"
                  >
                    ver la regla en el código
                  </a>
                </span>
              </div>
            </li>
          ))}
        </ol>
      </Seccion>

      <Seccion numero={5} titulo="Límites de esta constancia">
        <ul className="flex list-disc flex-col gap-2 pl-5 text-[14px] text-tinta-suave">
          <li>
            El presupuesto de la emergencia es una bolsa común: el tope de cada
            rubro sale del total de todos los aportantes. Una asignación queda a
            nombre de un aportante, pero el sistema no registra qué compromiso
            ni qué peso de ese compromiso la financió.
          </li>
          <li>
            Lo asignado a nombre de un aportante puede superar lo que ese
            aportante comprometió; el sistema no lo impide y aquí se informa.
            {totales.asignadoSobreLoComprometidoCop !== "0" ? (
              <strong className="text-tinta">
                {" "}
                En esta constancia:{" "}
                {formatearCop(totales.asignadoSobreLoComprometidoCop)} por
                encima de lo comprometido.
              </strong>
            ) : null}
          </li>
          <li>
            &ldquo;Recibido y verificado&rdquo; es la proporción de la cantidad
            esperada que el receptor registró; no incluye inspección física
            externa.
          </li>
        </ul>
        {constancia.otrosEventos.length ? (
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold">
              Registro del aportante, asignaciones anuladas e intentos a su
              nombre que no crearon nada
            </span>
            <Eventos eventos={constancia.otrosEventos} />
          </div>
        ) : null}
      </Seccion>

      <Seccion numero={6} titulo="Verificación">
        {constancia.codigo ? (
          <div className="flex flex-col gap-2 text-[14px]">
            <span>
              Código de verificación:{" "}
              <strong className="cifra font-mono text-[16px]">
                {constancia.codigo}
              </strong>
            </span>
            <span className="text-tinta-suave">
              Es la huella de lo que esta constancia afirma (montos, estados,
              eventos y verificaciones), con la secuencia del último evento
              incluido. Si cambia cualquiera de esas cifras o llega un evento
              nuevo del aporte, el código cambia y esta copia queda
              desactualizada.
            </span>
            {urlVerificacion ? (
              <a
                href={urlVerificacion}
                className="break-all font-mono text-[12px] underline underline-offset-2"
              >
                {urlVerificacion}
              </a>
            ) : null}
          </div>
        ) : (
          <p className="text-[14px] text-tinta-suave">
            Sin aporte vigente no hay constancia que verificar: este historial
            no tiene número ni código, y ningún código lo acredita como vigente.
          </p>
        )}
      </Seccion>

      <footer className="flex flex-col gap-2 border-t-4 border-double border-tinta pt-5 text-[13px] leading-relaxed">
        <p className="font-semibold">
          Esta constancia no es un certificado tributario.
        </p>
        <p className="text-tinta-suave">
          El certificado de donación lo expide la entidad receptora autorizada.
          Este documento es el soporte verificable que lo respalda: muestra qué
          se comprometió, a dónde se asignó y qué se facturó, recibió y pagó,
          con los eventos que lo prueban. La plataforma no recibe, no custodia y
          no transfiere el dinero.
        </p>
      </footer>
    </article>
  );
}
