import type { Sismo } from "@/lib/atlas/sismo";
import {
  formatearCop as cop,
  mayorCop,
  formatearPorcentaje as pct,
  proporcionBps,
} from "@/lib/formato";
import semanas from "@/public/datos/sismo/semanas.json";
import { embudo } from "./indicadores";
import { Monto, Pie, Tabla } from "./panel";

export function Estado({ datos, fuente }: { datos: Sismo; fuente: string }) {
  const etapas = embudo(datos.contratos);
  const { contratos, municipios, entidades, proveedoresJuridicos } =
    datos.meta.totales;
  const maximo = semanas.reduce(
    (m, s) =>
      mayorCop(m, mayorCop(s.valorCop, mayorCop(s.facturadoCop, s.pagadoCop))),
    "0",
  );
  const inicio = datos.meta.filtro.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  return (
    <section
      aria-label="Estado del corte público"
      className="mv-panel mv-estado"
    >
      <div className="mv-principal">
        <div className="mv-embudo">
          {etapas.map(({ nombre, valor, cantidad, porcentaje }) => (
            <div className="mv-etapa" key={nombre}>
              <div>
                <span className="mv-dot" />
                {nombre}
              </div>
              <strong>
                {valor === null ? "Sin reporte" : <Monto valor={valor} />}
              </strong>
              <div className="mv-carril">
                <span>
                  <i
                    style={{
                      width: `${Math.min(10000, porcentaje ?? 0) / 100}%`,
                    }}
                  />
                </span>
                <b>{porcentaje === null ? "—" : pct(porcentaje)}</b>
              </div>
              {cantidad < contratos && (
                <small>{cantidad} contratos con reporte</small>
              )}
            </div>
          ))}
        </div>
        <nav className="mv-conteos" aria-label="Explorar el corte">
          {[
            ["Contratos", contratos, "ruta"],
            ["Entidades", entidades, "entidades"],
            ["Municipios", municipios, "territorio"],
            ["Proveedores jurídicos", proveedoresJuridicos, "proveedores"],
          ].map(([t, n, id]) => (
            <a key={t} href={`#${id}`}>
              <span>
                {t} <span aria-hidden="true">↓</span>
              </span>
              <strong>{n}</strong>
            </a>
          ))}
        </nav>
      </div>
      <div className="mv-ritmo">
        <h2>Por semana de firma</h2>
        <div className="mv-semanas" aria-hidden="true">
          {semanas.map((s) => (
            <div
              key={s.semana}
              title={`${s.inicio} · Firmado ${cop(s.valorCop)} · Facturado ${cop(s.facturadoCop)} · Pagado ${cop(s.pagadoCop)}`}
              className={
                inicio && s.inicio <= inicio && inicio <= s.fin
                  ? "mv-sismo"
                  : ""
              }
            >
              {[s.valorCop, s.facturadoCop, s.pagadoCop].map((v, i) => (
                <i
                  key={etapas[i].nombre}
                  style={{ height: `${proporcionBps(v, maximo) / 100}%` }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mv-eje">
          <span>Sismo · {inicio}</span>
          <span>{semanas.at(-1)?.fin}</span>
        </div>
        <Tabla
          titulo="Ver montos semanales"
          campos={["Desde", "Firmado", "Facturado", "Pagado"]}
          filas={semanas.map((s) => [
            s.inicio,
            cop(s.valorCop),
            cop(s.facturadoCop),
            cop(s.pagadoCop),
          ])}
        />
      </div>
      <Pie fuente={`${fuente} · COP · Porcentaje del valor firmado`} />
    </section>
  );
}
