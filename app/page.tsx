import { leerTablero } from "@control-vivo/kernel";
import Link from "next/link";
import { connection } from "next/server";
import { Etiqueta } from "@/components/nivel";
import { Refrescar } from "@/components/refrescar";
import { agruparPorFrente, BarraCupo, usadoDe } from "@/components/tablero";
import { leerAportantes } from "@/lib/constancia";
import {
  formatearCop,
  formatearFecha,
  formatearPorcentaje,
} from "@/lib/formato";
import { leerResumenPublico } from "@/lib/lecturas";
import { WORKSPACE_DEMO } from "@/lib/sesion";

/**
 * Vista Ciudadana: pública y de solo lectura. Muestra cifras agregadas por
 * rubro y conteos; ningún NIT, persona ni id de usuario.
 */
export default async function VistaCiudadana() {
  await connection();
  const [tablero, resumen, aportantes] = await Promise.all([
    leerTablero(WORKSPACE_DEMO),
    leerResumenPublico(WORKSPACE_DEMO),
    leerAportantes(WORKSPACE_DEMO),
  ]);
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-[17px] font-bold tracking-tight">
            Control Vivo
          </span>
          <span className="text-[14px] text-tinta-suave">Vista ciudadana</span>
        </div>
        <Link
          href="/entrar"
          className="inline-flex h-9 items-center rounded-full border border-linea bg-superficie px-4 text-[14px] font-medium hover:bg-tenue"
        >
          Mesa de Control →
        </Link>
      </header>

      {!tablero ? (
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

          <section className="flex flex-col gap-8">
            {agruparPorFrente(tablero.rubros).map((grupo) => (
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
                    <span className="flex items-center gap-4">
                      <span className="cifra text-[14px] text-tinta-suave">
                        {aportante.comprometidoCop === "0"
                          ? "Sin aporte vigente"
                          : `${formatearCop(aportante.comprometidoCop)} comprometidos`}
                      </span>
                      <Link
                        href={`/constancia/${aportante.actorId}`}
                        className="text-[14px] font-medium underline underline-offset-2"
                      >
                        Constancia de aporte →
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
    </main>
  );
}
