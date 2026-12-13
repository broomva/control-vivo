import type { Sismo } from "@/lib/atlas/sismo";
import {
  formatearCop as cop,
  mayorCop,
  formatearPorcentaje as pct,
  proporcionBps,
} from "@/lib/formato";

import { embudo } from "./indicadores";
import { Pie, Tabla } from "./panel";

export function Estado({ datos, fuente }: { datos: Sismo; fuente: string }) {
  const { semanas } = datos;
  const etapas = embudo(datos.contratos);
  const pago = etapas[2];
  const maximo = semanas.reduce(
    (m, s) =>
      mayorCop(
        m,
        mayorCop(s.valorCop, mayorCop(s.facturadoCop ?? "0", s.pagadoCop)),
      ),
    "0",
  );
  const inicio = datos.meta.filtro.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  return (
    <section
      id="dinero"
      aria-labelledby="mv-dinero"
      className="mv-panel mv-estado"
    >
      <div className="mv-principal">
        <h2 id="mv-dinero">¿Cuánto se contrató?</h2>
        <p className="text-sm font-semibold">
          Totales del corte completo · {datos.meta.totales.contratos} contratos
        </p>
        <strong className="mv-total">
          {etapas[0].valor === null ? "Sin reporte" : cop(etapas[0].valor)}
        </strong>
        <div className="mv-embudo">
          {etapas.map(({ nombre, valor, cantidad, porcentaje }) => (
            <div className="mv-etapa" key={nombre}>
              <div>
                <span className="mv-dot" />
                {nombre}
              </div>
              <strong>
                {nombre === "Firmado"
                  ? `${cantidad} contratos`
                  : valor === null
                    ? "Sin reporte"
                    : cop(valor)}
              </strong>
              <div className="mv-carril">
                <span>
                  <i
                    style={{
                      width: `${Math.min(10000, porcentaje ?? 0) / 100}%`,
                    }}
                  />
                </span>
                <b>{porcentaje === null ? "Sin dato" : pct(porcentaje)}</b>
              </div>
              {cantidad < datos.contratos.length && (
                <small>{cantidad} contratos con reporte</small>
              )}
            </div>
          ))}
        </div>
        <p className="mv-lectura">
          {pago.porcentaje === null ? (
            "No se puede calcular el avance del pago."
          ) : (
            <>
              Los pagos reportados equivalen al{" "}
              <strong>{pct(pago.porcentaje)}</strong> del valor firmado.
            </>
          )}
        </p>
      </div>
      <div className="mv-ritmo">
        <h2>Por semana de firma</h2>
        <div className="mv-semanas" aria-hidden="true">
          {semanas.map((s) => (
            <div
              key={s.semana}
              title={`${s.inicio ?? s.semana} · Firmado ${cop(s.valorCop)} · Facturado ${s.facturadoCop ? cop(s.facturadoCop) : "Sin dato"} · Pagado ${cop(s.pagadoCop)}`}
              className={
                inicio &&
                s.inicio &&
                s.fin &&
                s.inicio <= inicio &&
                inicio <= s.fin
                  ? "mv-sismo"
                  : ""
              }
            >
              {[s.valorCop, s.facturadoCop, s.pagadoCop].map((v, i) => (
                <i
                  key={etapas[i].nombre}
                  style={{
                    height: `${proporcionBps(v ?? "0", maximo) / 100}%`,
                  }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mv-eje">
          <span>
            {inicio
              ? `Sismo · ${inicio}`
              : (semanas[0]?.inicio ?? semanas[0]?.semana)}
          </span>
          <span>{semanas.at(-1)?.fin ?? semanas.at(-1)?.semana}</span>
        </div>
        <Tabla
          titulo="Ver montos semanales"
          campos={["Desde", "Firmado", "Facturado", "Pagado"]}
          filas={semanas.map((s) => [
            s.inicio ?? s.semana,
            cop(s.valorCop),
            s.facturadoCop ? cop(s.facturadoCop) : "Sin dato",
            cop(s.pagadoCop),
          ])}
        />
      </div>
      <Pie
        fuente={`${fuente} · COP · La búsqueda de «sismo» o «terremoto» puede incluir contratos ajenos a la emergencia.`}
        vista={null}
      />
    </section>
  );
}
