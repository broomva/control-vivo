import Link from "next/link";
import { connection } from "next/server";
import { Ciudadana } from "@/components/atlas/ciudadana";
import { Etiqueta } from "@/components/nivel";
import { Refrescar } from "@/components/refrescar";
import { agruparPorFrente, BarraCupo, usadoDe } from "@/components/tablero";
import {
  Alertas,
  Compras,
  DescargaOcds,
  Elegido,
  ETIQUETA_GRUPO,
  Etapas,
  Filtros,
  MetricaDelReto,
  PorRubro,
} from "@/components/vista/vista";
import {
  formatearCop,
  formatearFecha,
  formatearPorcentaje,
} from "@/lib/formato";
import { WORKSPACE_DEMO } from "@/lib/sesion";
import { enlaceVista, leerVistaCiudadana } from "@/lib/vista";

/**
 * Vista Ciudadana: pública y de solo lectura. Responde «dónde está el dinero,
 * y dónde está el mío»: la selección (aportante, rubro, estado, compra) vive
 * en la dirección, así un enlace abre exactamente la misma vista. Ningún NIT,
 * persona natural ni id de usuario.
 */
export default async function VistaCiudadana({
  searchParams,
}: PageProps<"/vista">) {
  await connection();
  // Una sola lectura, en una sola instantánea: el total del encabezado, los
  // cupos, los aportantes y la vista filtrada son del mismo momento.
  const datos = await leerVistaCiudadana(WORKSPACE_DEMO, await searchParams);
  const tablero = datos?.tablero;
  const resumen = datos?.resumen;
  const aportantes = datos?.vista.opciones.aportantes ?? [];
  const filtrado = Boolean(
    datos &&
      (datos.seleccion.aportante ||
        datos.seleccion.rubro ||
        datos.seleccion.estado),
  );
  // Con un filtro, el cupo se muestra solo de los rubros que la selección toca.
  const rubrosEnVista = new Set(
    datos
      ? [
          ...datos.vista.porRubro.map((r) => r.rubroId),
          ...(datos.vista.filtro.rubro
            ? [datos.vista.filtro.rubro.rubroId]
            : []),
        ]
      : [],
  );
  const rubrosCupo =
    tablero?.rubros.filter((r) => !filtrado || rubrosEnVista.has(r.rubroId)) ??
    [];
  return (
    <Ciudadana>
      {!tablero || !resumen ? (
        <p className="text-tinta-suave">Aún no hay una emergencia publicada.</p>
      ) : (
        <>
          <section className="flex flex-col gap-4 border-b border-linea pb-8">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                {tablero.nombre}
              </h1>
              <Etiqueta>Datos de demostración, ficticios</Etiqueta>
            </div>
            <p className="max-w-3xl text-[16px] text-tinta-suave">
              Cuánto ha comprometido la emergencia y cómo va cada rubro. Las
              reglas se verifican antes de asignar el dinero: un rubro que llega
              a su tope no admite más gasto.
            </p>
            <DescargaOcds />
            <dl className="grid grid-cols-2 gap-6 pt-2 sm:grid-cols-4">
              <div className="col-span-2 flex flex-col gap-1">
                <dt className="text-[13px] text-tinta-suave">
                  Total comprometido por todos los actores
                </dt>
                <dd className="cifra text-4xl font-bold tracking-tight">
                  {formatearCop(tablero.totalComprometidoCop)}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-[13px] text-tinta-suave">
                  Alertas abiertas
                </dt>
                <dd className="cifra text-4xl font-bold tracking-tight">
                  {tablero.alertasAbiertas}
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-[13px] text-tinta-suave">
                  Intentos bloqueados por las reglas
                </dt>
                <dd className="cifra text-4xl font-bold tracking-tight">
                  {resumen.intentosBloqueados}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px] text-tinta-suave">
              <span>
                Última acción registrada:{" "}
                {resumen.ultimaAccion
                  ? formatearFecha(resumen.ultimaAccion)
                  : "ninguna todavía"}
              </span>
              <Refrescar leidoEn={tablero.actualizadoEn} cadaMs={15000} />
            </div>
          </section>

          {datos ? (
            <section
              id="vista"
              className="flex scroll-mt-6 flex-col gap-5 border-b border-linea pb-10"
            >
              <div className="flex flex-col gap-1">
                <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  ¿Qué pasó con el dinero?
                </h2>
                <p className="max-w-2xl text-[15px] text-tinta-suave">
                  Elige un aportante, un rubro o un estado del dinero. Toda la
                  página se ajusta y la dirección guarda la selección para
                  compartirla.
                </p>
              </div>
              <Filtros datos={datos} />
              <Elegido datos={datos} />
              {datos.avisos.map((aviso) => (
                <p key={aviso} className="text-[13px] text-revision">
                  {aviso}
                </p>
              ))}
              <MetricaDelReto datos={datos} />
              <div className="flex max-w-3xl flex-col gap-2">
                <p className="text-[17px] font-semibold leading-snug tracking-tight">
                  {datos.frase}
                </p>
                {datos.significa.map((texto) => (
                  <p key={texto} className="text-[14px] text-tinta-suave">
                    {texto}
                  </p>
                ))}
                {datos.vista.filtro.aportante ? (
                  <p className="flex flex-wrap gap-x-4 text-[14px]">
                    {aportantes.find(
                      (a) =>
                        a.actorId === datos.vista.filtro.aportante?.actorId,
                    )?.hayConstancia ? (
                      <Link
                        href={`/constancia/${datos.vista.filtro.aportante.actorId}`}
                        className="font-medium underline underline-offset-2"
                      >
                        Constancia de aporte →
                      </Link>
                    ) : null}
                    <Link
                      href={`/constancia/${datos.vista.filtro.aportante.actorId}/seguimiento`}
                      className="font-medium underline underline-offset-2"
                    >
                      Seguimiento →
                    </Link>
                  </p>
                ) : null}
              </div>
              <Etapas
                etapas={datos.vista.seleccion.etapas}
                total={datos.vista.seleccion.asignadoCop}
                datos={datos}
              />
              <div className="grid gap-8 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
                <div className="flex flex-col gap-8">
                  <div className="flex flex-col gap-3">
                    <h3 className={ETIQUETA_GRUPO}>Por rubro</h3>
                    <PorRubro datos={datos} />
                  </div>
                  <div className="flex flex-col gap-3">
                    <h3 className={ETIQUETA_GRUPO}>Compras</h3>
                    <Compras datos={datos} />
                  </div>
                </div>
                <div className="flex flex-col gap-3">
                  <h3 className={ETIQUETA_GRUPO}>Alertas abiertas</h3>
                  <p className="text-[13px] text-tinta-suave">
                    Hechos registrados por las reglas antes de mover el dinero.
                    Orientan la revisión humana; no son acusaciones.
                  </p>
                  <Alertas datos={datos} />
                </div>
              </div>
            </section>
          ) : null}

          <section className="flex flex-col gap-8">
            {filtrado ? (
              <p className="text-[13px] text-tinta-suave">
                Cupo de los rubros de esta selección, sobre todo el fondo.
              </p>
            ) : null}
            {filtrado && !rubrosCupo.length ? (
              <p className="rounded-ficha bg-tenue/60 px-4 py-3.5 text-[15px] text-tinta-suave">
                No hay rubros con compras en esta selección.
              </p>
            ) : null}
            {agruparPorFrente(rubrosCupo).map((grupo) => (
              <div key={grupo.frente} className="flex flex-col gap-3">
                <h2 className="text-[13px] font-semibold uppercase tracking-wide text-tinta-suave">
                  {grupo.frente}
                </h2>
                <ul className="grid gap-2.5 md:grid-cols-2">
                  {grupo.rubros.map((rubro) => (
                    <li
                      key={rubro.rubroId}
                      className={`flex flex-col gap-3 rounded-ficha px-4 py-3.5 ${
                        rubro.congelado ? "bg-bloqueo-tenue" : "bg-tenue/60"
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-[16px] font-semibold tracking-tight">
                          {rubro.nombre}
                        </h3>
                        <span className="cifra text-[13px] text-tinta-suave">
                          {formatearPorcentaje(rubro.topeBps)} del total
                        </span>
                      </div>
                      {rubro.congelado ? (
                        <span className="text-[13px] font-semibold text-bloqueo">
                          ❄ Congelado: quedó sobre su tope y no admite gasto
                          nuevo.
                        </span>
                      ) : null}
                      <BarraCupo rubro={rubro} />
                      <dl className="grid grid-cols-3 gap-3 text-[13px]">
                        <div>
                          <dt className="text-tinta-suave">Tope</dt>
                          <dd className="cifra font-semibold">
                            {formatearCop(rubro.topeCop)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-tinta-suave">Usado</dt>
                          <dd className="cifra font-semibold">
                            {formatearCop(usadoDe(rubro))}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-tinta-suave">Disponible</dt>
                          <dd className="cifra font-semibold">
                            {formatearCop(rubro.disponibleCop)}
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
          {aportantes.length ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-tinta-suave">
                Aportantes
              </h2>
              <ul className="flex flex-col divide-y divide-linea border-y border-linea">
                {aportantes.map((aportante) => (
                  <li
                    key={aportante.actorId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <span className="text-[15px] font-semibold">
                      {aportante.nombre}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="cifra text-[14px] text-tinta-suave">
                        {aportante.hayConstancia
                          ? `${formatearCop(aportante.comprometidoCop)} comprometidos`
                          : "Sin compromiso vigente"}
                      </span>
                      {aportante.hayConstancia ? (
                        <Link
                          href={`/constancia/${aportante.actorId}`}
                          className="whitespace-nowrap text-[14px] font-medium underline underline-offset-2"
                        >
                          Constancia de aporte →
                        </Link>
                      ) : null}
                      <Link
                        href={`/constancia/${aportante.actorId}/seguimiento`}
                        className="whitespace-nowrap text-[14px] font-medium underline underline-offset-2"
                      >
                        Seguimiento →
                      </Link>
                      <Link
                        href={enlaceVista({ aportante: aportante.actorId })}
                        className="whitespace-nowrap text-[14px] font-medium underline underline-offset-2"
                      >
                        Ver sus compras →
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <footer className="border-t border-linea pt-6 text-[13px] text-tinta-suave">
            Usado = apartado + contratado + pagado. Las verificaciones DIAN y
            RUES de este prototipo son simuladas. GovTech Hackathon 2026.
          </footer>
        </>
      )}
    </Ciudadana>
  );
}
