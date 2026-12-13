import { ACCIONES, type Rol } from "@control-vivo/ontology";
import Link from "next/link";
import { BarraCupo, totalesTablero, usadoDe } from "@/components/tablero";
import {
  formatearCop as cop,
  formatearFecha,
  formatearPorcentaje as pct,
  proporcionBps,
} from "@/lib/formato";
import { AvisoReproduccion } from "./aviso-reproduccion";
import { actividad, type Lectura, operacion } from "./indicadores";
import { Monto, Panel, Tabla } from "./panel";

export function Decisiones({
  pagina,
  fuente,
  estado = operacion(pagina),
  conReproduccion = false,
  rol,
}: {
  rol: Rol;
  estado?: ReturnType<typeof operacion>;
  conReproduccion?: boolean;
  pagina: Lectura;
  fuente: string;
}) {
  const { tablero: t } = pagina;
  const { activa, conFondo, enRevision, porAprobar, usado, topes } = estado;
  if (!activa) {
    const acciones = ACCIONES.filter((a) => a.roles.includes(rol));
    const accion =
      acciones.find((a) => a.id === "asignacion.crear") ??
      acciones.find((a) => a.id === "actor.registrar");
    return (
      <section className="mv-vacio">
        <div>
          <h2>Lo que decide la Mesa</h2>
          <p>
            Cuando el ordenador registre la primera asignación, verás el cupo
            por rubro, las alertas y las facturas en revisión.
          </p>
        </div>
        <Link className="mv-accion" href="/mesa/acciones">
          {accion?.id === "asignacion.crear"
            ? "Registrar asignación"
            : (accion?.titulo ?? "Ver acciones")}{" "}
          ↗
        </Link>
      </section>
    );
  }
  const totales = totalesTablero(t);
  return (
    <>
      {conFondo && (
        <Panel
          clase="mv-ocho"
          id="cupos"
          titulo="Cupo por rubro"
          fuente={fuente}
        >
          {conReproduccion && <AvisoReproduccion />}
          <div className="mv-grande">
            <Monto valor={t.totalComprometidoCop} />
          </div>
          <p>
            Comprometido · {cop(topes)} en topes · {cop(usado)} en uso
          </p>
          <p>
            Facturado con soporte validado {cop(t.facturadoCop)} · Pagado por la
            Mesa {cop(totales.pagada)}
          </p>
          {totales.congelados > 0 && (
            <p className="mv-aviso">
              {totales.congelados} con cupo congelado ·{" "}
              {cop(totales.sinRespaldo)} sin respaldo
            </p>
          )}
          <div className="mv-claves">
            {[
              ["bg-pagada", "Pagada"],
              ["bg-contratada", "Contratada"],
              ["rayado-apartada", "Apartada"],
              ["bg-libre", "Libre"],
              ["rayado-bloqueo", "Sin respaldo"],
              ["bg-tinta", "Tope excedido"],
            ].map(([clase, nombre]) => (
              <span key={clase}>
                <i className={clase} />
                {nombre}
              </span>
            ))}
          </div>
          {t.rubros.map((r) => (
            <details className="mv-rubro" key={r.rubroId}>
              <summary>
                <span>
                  {r.nombre} · {pct(r.topeBps)}
                  {r.congelado ? " · Congelado" : ""}
                </span>
                <span>
                  <Monto valor={usadoDe(r)} /> de <Monto valor={r.topeCop} />
                </span>
                <BarraCupo rubro={r} />
              </summary>
              <dl>
                {[
                  ["Tope", r.topeCop],
                  ["Pagada", r.pagadaCop],
                  ["Contratada", r.contratadaCop],
                  ["Apartada", r.apartadaCop],
                  ["Libre", r.disponibleCop],
                  ["Sin respaldo", r.sinRespaldoCop],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{cop(v)}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </Panel>
      )}
      <Panel
        id="decisiones"
        titulo="Lo que decide la Mesa"
        clase={conFondo ? "mv-cuatro" : ""}
        fuente={fuente}
        vista="espina"
      >
        <div className="mv-decisiones">
          <Link href="/mesa/alertas">
            <strong>{t.alertasAbiertas}</strong>
            <span>Alertas abiertas</span>↗
          </Link>
          <Link href="/mesa/acciones">
            <strong>{porAprobar}</strong>
            <span>Asignaciones por aprobar</span>↗
          </Link>
          <Link href="/mesa/acciones">
            <strong>{enRevision}</strong>
            <span>
              Facturas en revisión
              <small>{cop(t.facturadoEnRevisionCop)} pendientes</small>
            </span>
            ↗
          </Link>
        </div>
        <Link className="mv-accion" href="/mesa/acciones">
          Ir a acciones ↗
        </Link>
      </Panel>
    </>
  );
}

export function Agente({
  pagina,
  fuente,
}: {
  pagina: Lectura;
  fuente: string;
}) {
  const { notas, avisos, horas } = actividad(pagina.vista.alertas);
  if (!horas.length) return null;
  const maximo = Math.max(...horas.map((h) => h[1]));
  const series = horas.map(
    ([hora, n]) => [formatearFecha(`${hora}:00:00Z`), n] as const,
  );
  return (
    <Panel
      id="actividad"
      titulo="Actividad del agente"
      vista="espina"
      fuente={fuente}
    >
      <div className="mv-grande">{notas + avisos}</div>
      <p>
        Avisos abiertos · {notas} de notas y {avisos} de mensajería. Un mensaje
        puede generar varios avisos.
      </p>
      <div className="mv-horas" aria-hidden="true">
        {series.map(([hora, n]) => (
          <i
            key={hora}
            title={`${hora} · ${n}`}
            style={{
              height: `${proporcionBps(String(n), String(maximo)) / 100}%`,
            }}
          />
        ))}
      </div>
      <Tabla
        titulo="Horas con actividad · Colombia"
        campos={["Hora", "Avisos abiertos"]}
        filas={series.map(([hora, n]) => [hora, n])}
      />
    </Panel>
  );
}
