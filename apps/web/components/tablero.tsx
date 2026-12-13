import type { Tablero, TableroRubro } from "@control-vivo/ontology";
import {
  formatearCop,
  formatearPorcentaje,
  mayorCop,
  proporcionBps,
  sumarCop,
} from "@/lib/formato";

function ancho(parte: string, escala: string): string {
  return `${proporcionBps(parte, escala) / 100}%`;
}

export function usadoDe(rubro: TableroRubro): string {
  return sumarCop(rubro.apartadaCop, rubro.contratadaCop, rubro.pagadaCop);
}

/**
 * Una barra apilada contra el tope: pagada, contratada y apartada (rayada);
 * lo que queda hasta el tope es lo disponible. Si el rubro quedó sobre su
 * tope, la escala crece, una línea marca el tope y lo que sobra va rayado en
 * rojo como sin respaldo.
 */
export function BarraCupo({
  rubro,
  alta = false,
}: {
  rubro: TableroRubro;
  alta?: boolean;
}) {
  const usado = usadoDe(rubro);
  const escala = mayorCop(rubro.topeCop, usado);
  const sobre = BigInt(rubro.sinRespaldoCop) > 0n;
  const etiqueta = `Tope ${formatearCop(rubro.topeCop)}: pagada ${formatearCop(rubro.pagadaCop)}, contratada ${formatearCop(rubro.contratadaCop)}, apartada ${formatearCop(rubro.apartadaCop)}, disponible ${formatearCop(rubro.disponibleCop)}${sobre ? `, sin respaldo ${formatearCop(rubro.sinRespaldoCop)}` : ""}`;
  return (
    <div
      role="img"
      aria-label={etiqueta}
      className={`relative w-full overflow-hidden rounded-[5px] bg-libre ${alta ? "h-5" : "h-3"}`}
    >
      {BigInt(escala) > 0n ? (
        <>
          <div className="absolute inset-y-0 left-0 flex w-full">
            <div
              className="bg-pagada"
              style={{ width: ancho(rubro.pagadaCop, escala) }}
            />
            <div
              className="bg-contratada"
              style={{ width: ancho(rubro.contratadaCop, escala) }}
            />
            <div
              className="rayado-apartada"
              style={{ width: ancho(rubro.apartadaCop, escala) }}
            />
          </div>
          {sobre ? (
            <>
              <div
                className="rayado-bloqueo absolute inset-y-0 right-0 opacity-90"
                style={{ width: ancho(rubro.sinRespaldoCop, escala) }}
              />
              <div
                className="absolute inset-y-[-2px] w-[3px] bg-tinta"
                style={{ left: ancho(rubro.topeCop, escala) }}
              />
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Cifra({
  titulo,
  valor,
  muestra,
  fuerte = false,
}: {
  titulo: string;
  valor: string;
  muestra?: string;
  fuerte?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex items-center gap-1.5 text-[12px] text-tinta-suave">
        {muestra ? (
          <span
            aria-hidden
            className={`inline-block size-2.5 rounded-[3px] ${muestra}`}
          />
        ) : null}
        {titulo}
      </span>
      <span
        className={`cifra truncate text-[15px] ${fuerte ? "font-semibold" : ""}`}
      >
        {formatearCop(valor)}
      </span>
    </div>
  );
}

export function FilaRubro({ rubro }: { rubro: TableroRubro }) {
  const sobre = BigInt(rubro.sinRespaldoCop) > 0n;
  return (
    <li
      className={`flex flex-col gap-3 rounded-ficha px-4 py-3.5 ${
        rubro.congelado ? "bg-bloqueo-tenue" : "bg-tenue/60"
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <h3 className="text-[16px] font-semibold tracking-tight">
            {rubro.nombre}
          </h3>
          <span className="font-mono text-[11px] text-tinta-tenue">
            {rubro.codigo}
          </span>
          {rubro.esReserva ? (
            <span className="font-mono text-[11px] text-tinta-suave">
              reserva
            </span>
          ) : null}
        </div>
        <div className="cifra flex items-baseline gap-2 text-[14px]">
          <span className="font-semibold">
            {formatearPorcentaje(rubro.topeBps)}
          </span>
          <span className="text-tinta-suave">del total →</span>
          <span className="font-semibold">{formatearCop(rubro.topeCop)}</span>
        </div>
      </div>
      {rubro.congelado ? (
        <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-bloqueo">
          <span className="inline-flex h-6 items-center gap-1 rounded-md bg-bloqueo px-2 text-[12px] text-white">
            <span aria-hidden>❄</span> CONGELADO
          </span>
          Quedó sobre su tope: no admite asignaciones nuevas hasta que entre
          presupuesto o se reasignen porcentajes.
        </p>
      ) : null}
      <BarraCupo rubro={rubro} alta />
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5">
        <Cifra titulo="Pagada" valor={rubro.pagadaCop} muestra="bg-pagada" />
        <Cifra
          titulo="Contratada"
          valor={rubro.contratadaCop}
          muestra="bg-contratada"
        />
        <Cifra
          titulo="Apartada"
          valor={rubro.apartadaCop}
          muestra="rayado-apartada"
        />
        <Cifra
          titulo="Disponible"
          valor={rubro.disponibleCop}
          muestra="bg-libre border border-linea"
          fuerte
        />
        {sobre ? (
          <Cifra
            titulo="Sin respaldo"
            valor={rubro.sinRespaldoCop}
            muestra="rayado-bloqueo"
            fuerte
          />
        ) : (
          <Cifra titulo="Sin respaldo" valor={rubro.sinRespaldoCop} />
        )}
      </div>
    </li>
  );
}

export function agruparPorFrente(rubros: TableroRubro[]) {
  const grupos = new Map<string, TableroRubro[]>();
  for (const rubro of rubros) {
    grupos.set(rubro.frente, [...(grupos.get(rubro.frente) ?? []), rubro]);
  }
  return [...grupos.entries()].map(([frente, lista]) => ({
    frente,
    rubros: lista,
  }));
}

export function totalesTablero(tablero: Tablero) {
  const r = tablero.rubros;
  return {
    apartada: sumarCop("0", ...r.map((x) => x.apartadaCop)),
    contratada: sumarCop("0", ...r.map((x) => x.contratadaCop)),
    pagada: sumarCop("0", ...r.map((x) => x.pagadaCop)),
    sinRespaldo: sumarCop("0", ...r.map((x) => x.sinRespaldoCop)),
    congelados: r.filter((x) => x.congelado).length,
  };
}

export function CabeceraTotal({ tablero }: { tablero: Tablero }) {
  const totales = totalesTablero(tablero);
  return (
    <section className="flex flex-col gap-5 border-b border-linea pb-6">
      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-medium uppercase tracking-wide text-tinta-suave">
          Total comprometido por todos los actores
        </span>
        <span className="cifra text-4xl font-bold tracking-tight sm:text-5xl">
          {formatearCop(tablero.totalComprometidoCop)}
        </span>
        <p className="max-w-3xl text-[15px] text-tinta-suave">
          Es la base de todos los topes: el tope de cada rubro es su porcentaje
          de este total y se recalcula con cada compromiso que entra o sale.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <dt className="text-[12px] text-tinta-suave">
            Facturado con soporte validado
          </dt>
          <dd className="cifra text-xl font-semibold">
            {formatearCop(tablero.facturadoCop)}
          </dd>
          {BigInt(tablero.facturadoEnRevisionCop) > 0n && (
            <dd className="text-[12px] text-tinta-suave">
              Más {formatearCop(tablero.facturadoEnRevisionCop)} en facturas en
              revisión
            </dd>
          )}
        </div>
        <div>
          <dt className="text-[12px] text-tinta-suave">Pagado</dt>
          <dd className="cifra text-xl font-semibold">
            {formatearCop(totales.pagada)}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] text-tinta-suave">Alertas abiertas</dt>
          <dd className="cifra text-xl font-semibold">
            {tablero.alertasAbiertas}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] text-tinta-suave">Rubros congelados</dt>
          <dd
            className={`cifra text-xl font-semibold ${totales.congelados > 0 ? "text-bloqueo" : ""}`}
          >
            {totales.congelados}
            {totales.congelados > 0 ? (
              <span className="ml-2 text-[13px] font-medium">
                sin respaldo {formatearCop(totales.sinRespaldo)}
              </span>
            ) : null}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function ListaRubros({ tablero }: { tablero: Tablero }) {
  if (tablero.rubros.length === 0) {
    return (
      <p className="text-tinta-suave">Este espacio aún no tiene rubros.</p>
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {agruparPorFrente(tablero.rubros).map((grupo) => (
        <section key={grupo.frente} className="flex flex-col gap-3">
          <h2 className="text-[13px] font-semibold uppercase tracking-wide text-tinta-suave">
            {grupo.frente}
          </h2>
          <ul className="flex flex-col gap-2.5">
            {grupo.rubros.map((rubro) => (
              <FilaRubro key={rubro.rubroId} rubro={rubro} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Versión compacta para acompañar el panel de acciones. */
export function CuadreCompacto({ tablero }: { tablero: Tablero }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] text-tinta-suave">Total comprometido</span>
        <span className="cifra font-semibold">
          {formatearCop(tablero.totalComprometidoCop)}
        </span>
      </div>
      <ul className="flex flex-col gap-2.5">
        {tablero.rubros.map((rubro) => (
          <li key={rubro.rubroId} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span
                className={`truncate ${rubro.congelado ? "font-semibold text-bloqueo" : ""}`}
              >
                {rubro.congelado ? "❄ " : ""}
                {rubro.nombre}
              </span>
              <span className="cifra shrink-0 text-tinta-suave">
                libre {formatearCop(rubro.disponibleCop)}
              </span>
            </div>
            <BarraCupo rubro={rubro} />
          </li>
        ))}
      </ul>
    </div>
  );
}
