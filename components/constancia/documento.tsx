import type { TipoActor } from "@control-vivo/ontology";
import { Etiqueta } from "@/components/nivel";
import {
  type ConstanciaPublica,
  ESTADOS_FRACCION,
  type Fraccion,
  type SeguimientoPublico,
  TITULO_CONSTANCIA,
  TITULO_SEGUIMIENTO,
} from "@/lib/constancia";
import { formatearCop, formatearFecha } from "@/lib/formato";

const TIPOS: Record<TipoActor, string> = {
  publico: "Entidad pública",
  privado: "Empresa privada",
  ong: "Organización sin ánimo de lucro",
  cooperante: "Cooperación internacional",
};

function Hoja({ children }: { children: React.ReactNode }) {
  return (
    <article className="flex flex-col gap-8 rounded-hoja border border-linea bg-superficie px-6 py-8 shadow-[0_1px_0_rgba(20,18,16,0.04)] sm:px-12 sm:py-12 print:rounded-none print:border-0 print:px-0 print:py-0 print:shadow-none">
      {children}
    </article>
  );
}

function Encabezado({
  titulo,
  emergencia,
  actor,
  consultadaEn,
  numero,
}: {
  titulo: string;
  emergencia: string;
  actor: { nombre: string; tipo: TipoActor };
  consultadaEn: string;
  numero?: string;
}) {
  return (
    <header className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-4 border-double border-tinta pb-5">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold uppercase tracking-[0.16em] text-tinta-suave">
            Control Vivo · {emergencia}
          </span>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight sm:text-[34px]">
            {titulo}
          </h1>
        </div>
        {numero ? (
          <dl className="flex flex-col items-start gap-1 sm:items-end">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-tinta-suave">
              Número
            </dt>
            <dd className="cifra font-mono text-[20px] font-semibold">
              Nº {numero}
            </dd>
          </dl>
        ) : null}
      </div>
      <dl className="grid gap-x-8 gap-y-4 text-[14px] sm:grid-cols-2">
        <div className="flex flex-col gap-0.5">
          <dt className="text-[12px] text-tinta-suave">Aportante</dt>
          <dd className="text-[18px] font-semibold tracking-tight">
            {actor.nombre}
          </dd>
          <dd className="text-tinta-suave">{TIPOS[actor.tipo]}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[12px] text-tinta-suave">Consultada el</dt>
          <dd>{formatearFecha(consultadaEn)}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Etiqueta>Datos de demostración, ficticios</Etiqueta>
      </div>
    </header>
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

function Pie({ children }: { children: React.ReactNode }) {
  return (
    <footer className="flex flex-col gap-2 border-t-4 border-double border-tinta pt-5 text-[13px] leading-relaxed">
      {children}
    </footer>
  );
}

/** A. Constancia de aporte: solo compromisos vigentes, su total y su código. */
export function DocumentoConstancia({
  constancia,
  urlVerificacion,
}: {
  constancia: ConstanciaPublica;
  urlVerificacion: string;
}) {
  return (
    <Hoja>
      <Encabezado
        titulo={TITULO_CONSTANCIA}
        emergencia={constancia.emergencia}
        actor={constancia.actor}
        consultadaEn={constancia.consultadaEn}
        numero={constancia.numero}
      />
      <section className="flex flex-col gap-4">
        <dl>
          <Monto
            etiqueta="Compromiso vigente"
            valor={constancia.totalCop}
            fuerte
          />
        </dl>
        <ul className="flex flex-col divide-y divide-linea border-y border-linea text-[14px]">
          {constancia.compromisos.map((c) => (
            <li
              key={c.soporteRef}
              className="flex flex-wrap items-baseline justify-between gap-2 py-3"
            >
              <span className="cifra font-semibold">
                {formatearCop(c.montoCop)}
              </span>
              <span className="text-tinta-suave">
                Soporte <span className="font-mono">{c.soporteRef}</span> ·{" "}
                {formatearFecha(c.creadoEn)}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2 border-t border-linea pt-6 text-[14px]">
        <span>
          Código de verificación:{" "}
          <strong className="cifra font-mono text-[16px]">
            {constancia.codigo}
          </strong>
        </span>
        <span className="text-tinta-suave">
          Es la huella de lo que esta página muestra: aportante, compromisos
          vigentes, montos, fechas, referencias de soporte y total. Si cambia
          cualquiera de esos datos, el código cambia y esta copia deja de
          coincidir.
        </span>
        <a
          href={urlVerificacion}
          className="break-all font-mono text-[12px] underline underline-offset-2 print:no-underline"
        >
          {urlVerificacion}
        </a>
      </section>
      <Pie>
        <p className="font-semibold">
          Esta constancia no es un certificado tributario.
        </p>
        <p className="text-tinta-suave">
          El certificado de donación lo expide la entidad receptora autorizada.
          La plataforma no recibe, no custodia y no transfiere el dinero.
        </p>
      </Pie>
    </Hoja>
  );
}

function FraccionFila({ fraccion }: { fraccion: Fraccion }) {
  return (
    <li className="flex flex-col gap-3 rounded-ficha bg-tenue/60 px-4 py-3 break-inside-avoid print:bg-transparent print:px-0">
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
          <Monto etiqueta="Apartado" valor={fraccion.apartadoCop} />
        </dl>
      ) : (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Monto etiqueta="Contratado" valor={fraccion.contratadoCop} />
          <Monto etiqueta="Facturado" valor={fraccion.facturadoCop} />
          <Monto etiqueta="En revisión" valor={fraccion.enRevisionCop} />
          <Monto etiqueta="Recibido" valor={fraccion.recibidoCop} />
          <Monto etiqueta="Pagado" valor={fraccion.pagadoCop} />
        </dl>
      )}
    </li>
  );
}

/** B. Seguimiento del aporte: informativo, desde tablas, sin código. */
export function DocumentoSeguimiento({
  seguimiento,
}: {
  seguimiento: SeguimientoPublico;
}) {
  const { totales } = seguimiento;
  return (
    <Hoja>
      <Encabezado
        titulo={TITULO_SEGUIMIENTO}
        emergencia={seguimiento.emergencia}
        actor={seguimiento.actor}
        consultadaEn={seguimiento.consultadaEn}
      />
      <section className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Monto
            etiqueta="Compromiso vigente"
            valor={totales.comprometidoCop}
          />
          <Monto etiqueta="Retirado" valor={totales.retiradoCop} />
          <Monto etiqueta="Apartado" valor={totales.apartadoCop} />
          <Monto etiqueta="Contratado" valor={totales.contratadoCop} fuerte />
          <Monto etiqueta="Facturado" valor={totales.facturadoCop} />
          <Monto etiqueta="En revisión" valor={totales.enRevisionCop} />
          <Monto etiqueta="Recibido" valor={totales.recibidoCop} />
          <Monto etiqueta="Pagado" valor={totales.pagadoCop} />
        </dl>
        <p className="text-[13px] text-tinta-suave">
          Facturado: facturas con soporte validado. Las retenidas por un control
          van en &ldquo;En revisión&rdquo;. La bolsa de la emergencia es común:
          una asignación queda a nombre de este aportante, pero el sistema no
          registra qué peso de qué compromiso la financió. Las verificaciones de
          proveedor y factura se consultan en la Mesa de Control.
        </p>
        {seguimiento.fracciones.length ? (
          <ul className="flex flex-col gap-2.5">
            {seguimiento.fracciones.map((f) => (
              <FraccionFila key={f.clave} fraccion={f} />
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-tinta-suave">
            Todavía no hay asignaciones a nombre de este aportante.
          </p>
        )}
      </section>
      <Pie>
        <p className="font-semibold">Informativo. No es una constancia.</p>
      </Pie>
    </Hoja>
  );
}
