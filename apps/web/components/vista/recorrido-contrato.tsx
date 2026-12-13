import type { recorridoSecop } from "@/components/grafo/publico";
import {
  avanceBps,
  formatearCop,
  formatearPorcentaje,
  limitarBps,
} from "@/lib/formato";
import { Barra } from "./resumen";

const etapa =
  "ficha-tonal relative flex min-w-0 flex-col gap-1.5 wrap-anywhere after:absolute after:bottom-[-13px] after:left-5 after:size-2 after:rotate-45 after:border-r after:border-b after:border-solid after:border-[var(--croma-border-strong)] after:content-[''] last:after:hidden lg:after:top-1/2 lg:after:right-[-14px] lg:after:bottom-auto lg:after:left-auto lg:after:-translate-y-1/2 lg:after:-rotate-45";
const titulo = "text-[15px] leading-normal font-semibold tracking-[-.025em]";
const nota = "text-[12px] leading-[1.45] text-tinta-suave";
const importe = "cifra text-[18px] font-semibold";
const enlace =
  "inline-flex min-h-10 items-center text-[14px] font-semibold underline underline-offset-3";

export function RecorridoContrato({
  datos,
  consulta,
  plataforma,
  corte,
}: {
  datos: ReturnType<typeof recorridoSecop>;
  consulta: string;
  plataforma: string;
  corte: string;
}) {
  const caso = datos?.caso;
  const avance =
    caso?.pagado != null ? avanceBps(caso.pagado, caso.valor) : null;
  const params = new URLSearchParams(consulta ? { q: consulta } : {});
  if (caso) params.set("contrato", caso.id);
  params.set("relaciones", "1");

  return (
    <section
      id="recorrido"
      className="banda -mx-4 grid gap-4 px-4 py-5 sm:-mx-6 sm:px-6 sm:py-6"
      aria-labelledby="vc-recorrido"
    >
      <header className="grid max-w-[45rem] gap-1.5">
        <h2
          id="vc-recorrido"
          className="text-[28px] leading-[1.08] font-semibold tracking-[-.025em] sm:text-[34px]"
        >
          De la fuente al pago
        </h2>
        <p className="text-[15px] leading-relaxed text-tinta-suave">
          Consulta la financiación declarada, el rubro estimado y el pago
          reportado para un contrato del corte.
        </p>
      </header>
      {caso && datos ? (
        <>
          {datos.contratoAusente && (
            <output className={`block ${nota}`}>
              El contrato {datos.contratoAusente} no está en este corte. Se
              muestra el contrato {caso.id}.
            </output>
          )}
          <form
            action="/vista#recorrido"
            className="flex flex-wrap items-center gap-2"
          >
            {consulta && <input type="hidden" name="q" value={consulta} />}
            <label htmlFor="vc-ejemplo" className={titulo}>
              Contrato del corte
            </label>
            <select
              id="vc-ejemplo"
              name="contrato"
              className="min-h-10 max-w-full min-w-0 rounded-lg border border-linea bg-superficie px-3 text-[14px]"
              defaultValue={caso.id}
            >
              {datos.ejemplos.map((ejemplo) => (
                <option key={ejemplo.id} value={ejemplo.id}>
                  {ejemplo.id} · {ejemplo.rubro ?? "Sin rubro estimado"}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="min-h-10 cursor-pointer rounded-full bg-tinta px-5 text-[14px] font-semibold text-white"
            >
              Ver contrato
            </button>
          </form>
          <ol
            className="grid gap-4 lg:grid-cols-4 lg:gap-5"
            aria-label="Recorrido desde la fuente de financiación hasta el pago"
          >
            <li className={etapa}>
              <h3 className={titulo}>Fuente declarada</h3>
              {caso.fuentes.length > 0 ? (
                <dl className="grid gap-2">
                  {caso.fuentes.map((f) => (
                    <div key={f.nombre}>
                      <dt className={nota}>{f.nombre}</dt>
                      <dd className={importe}>{formatearCop(f.valor)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-[15px] leading-relaxed">
                  Sin desglose publicado
                </p>
              )}
            </li>
            <li className={etapa}>
              <h3 className={titulo}>Rubro estimado</h3>
              <p className="text-[15px] leading-relaxed">
                {caso.rubro ?? "Sin rubro identificable"}
              </p>
              <small className={nota}>Clasificación de Control Vivo</small>
            </li>
            <li className={etapa}>
              <h3 className={titulo}>Contrato firmado</h3>
              <p className={importe}>{formatearCop(caso.valor)}</p>
              <small className={nota}>{caso.entidad}</small>
              {caso.url && (
                <a className={enlace} href={caso.url}>
                  Abrir ficha en SECOP
                </a>
              )}
            </li>
            <li className={etapa}>
              <h3 className={`${titulo} flex items-center gap-2`}>
                {caso.pagado !== null && BigInt(caso.pagado) > 0n && (
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-ok"
                  />
                )}
                Pago reportado
              </h3>
              <p className={importe}>
                {caso.pagado === null
                  ? "Sin reporte"
                  : formatearCop(caso.pagado)}
              </p>
              {avance !== null && (
                <>
                  <Barra proporcion={limitarBps(avance)} />
                  <small className={nota}>
                    {formatearPorcentaje(avance)} del valor contratado
                  </small>
                </>
              )}
            </li>
          </ol>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
            <p className={nota}>
              {plataforma} · Corte{" "}
              <time dateTime={corte} className="font-mono">
                {corte}
              </time>{" "}
              · El importe pagado se informa a nivel de contrato.
            </p>
            <a className={enlace} href={`/vista?${params}#actores`}>
              Ver este contrato en el grafo →
            </a>
          </div>
        </>
      ) : (
        <p className={nota}>
          El recorrido de este corte aún no está disponible.
        </p>
      )}
    </section>
  );
}
