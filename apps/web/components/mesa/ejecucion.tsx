import { enlacePublico, type Sismo } from "@/lib/atlas/sismo";
import adiciones from "@/public/datos/sismo/adiciones.json";
import cdp from "@/public/datos/sismo/cdp.json";
import competencia from "@/public/datos/sismo/competencia.json";
import entregas from "@/public/datos/sismo/entregas.json";
import facturas from "@/public/datos/sismo/facturas.json";
import garantias from "@/public/datos/sismo/garantias.json";
import inversion from "@/public/datos/sismo/inversion.json";
import pagos from "@/public/datos/sismo/pagos.json";
import suspensiones from "@/public/datos/sismo/suspensiones.json";
import { Panel, Tabla } from "./panel";

type Props = { datos: Sismo; fuente: string };

export function Ejecucion({ datos, fuente }: Props) {
  const ids = new Set(datos.contratos.map((c) => c.id));
  if (!ids.size) return null;
  const etapas = [
    ["CDP", cdp],
    ["Garantía", garantias],
    ["Entrega", entregas],
    ["Factura", facturas],
    ["Plan de pago", pagos],
    ["Suspensión", suspensiones],
  ] as const;
  const filas = etapas.map(([nombre, archivo]) => {
    const registros = archivo.registros.filter((r) => ids.has(r.id));
    return {
      nombre,
      filas: registros.length,
      contratos: new Set(registros.map((r) => r.id)).size,
    };
  });
  const enSiif = new Set(
    cdp.registros
      .filter((r) => r.registradoEnSiif && ids.has(r.id))
      .map((r) => r.id),
  ).size;
  const adicionales = adiciones.contratos.filter(
    (c) => ids.has(c.id) && c.adicionesEnValor > 0,
  );
  const corte = datos.meta.corteDatos;
  return (
    <>
      {etapas.every(([, archivo]) => archivo.fuente.corteDatos === corte) &&
        adiciones.fuente.corteDatos === corte && (
          <Panel
            id="ejecucion"
            clase="mv-seis"
            titulo="Ejecución documentada"
            fuente={fuente}
            vista={null}
          >
            <div className="mv-grande">{ids.size} contratos</div>
            <p>
              Cada barra cuenta los contratos con registros en esa etapa. Un
              plan de pago no acredita un desembolso.
            </p>
            <div className="mv-etapas">
              {filas.map((f) => (
                <div key={f.nombre}>
                  <span>{f.nombre}</span>
                  <span className="mv-medida">
                    <i
                      style={{ width: `${(100 * f.contratos) / ids.size}%` }}
                    />
                  </span>
                  <b>{f.contratos}</b>
                </div>
              ))}
            </div>
            <p>
              De los contratos con CDP, {enSiif} tienen registro en SIIF. Se
              informan {adicionales.reduce((n, c) => n + c.adicionesEnValor, 0)}{" "}
              adiciones en valor en {adicionales.length} contratos.
            </p>
            <Tabla
              titulo="Ver registros de ejecución"
              campos={["Registro", "Filas", "Contratos"]}
              filas={filas.map((f) => [f.nombre, f.filas, f.contratos])}
            />
          </Panel>
        )}
      {competencia.fuente.corteDatos === corte && (
        <Ofertas fuente={fuente} ids={ids} />
      )}
      {inversion.fuente.corteDatos === corte && (
        <Proyectos datos={datos} fuente={fuente} />
      )}
    </>
  );
}

function Ofertas({ fuente, ids }: { fuente: string; ids: Set<string> }) {
  const procesos = competencia.procesos.filter((p) =>
    p.contratos.some((c) => ids.has(c)),
  );
  const grupos = Map.groupBy(procesos, (p) => p.ofertasRecibidas);
  const maximo = Math.max(0, ...[...grupos.keys()].filter((k) => k !== null));
  const cantidades = Array.from({ length: maximo + 1 }, (_, i) => ({
    ofertas: i,
    n: grupos.get(i)?.length ?? 0,
  }));
  const modalidades = Map.groupBy(procesos, (p) => p.modalidad);
  const sinOfertas = grupos.get(0) ?? [];
  const directas = sinOfertas.filter(
    (p) => p.modalidad === "Contratación directa",
  ).length;
  const especiales = sinOfertas.filter(
    (p) => p.modalidad === "Contratación régimen especial",
  ).length;
  const sinDato = grupos.get(null)?.length ?? 0;
  return (
    <Panel
      id="competencia"
      clase="mv-seis"
      titulo="Ofertas por proceso"
      fuente={fuente}
      vista={null}
    >
      <div className="mv-grande">{procesos.length} procesos</div>
      <p>
        De los {sinOfertas.length} procesos con cero ofertas registradas,{" "}
        {directas} son de contratación directa y {especiales} de régimen
        especial, modalidades en las que aquí no se esperan ofertas. Hay{" "}
        {sinDato} procesos sin dato. Varios contratos pueden compartir proceso.
      </p>
      <div className="mv-histograma mv-ofertas" aria-hidden="true">
        {cantidades.map(({ n, ofertas: i }) => (
          <div key={`ofertas-${i}`}>
            <b>{n}</b>
            <i
              style={{
                height: `${(100 * n) / Math.max(...cantidades.map((c) => c.n), 1)}%`,
              }}
            />
            <span>{i}</span>
          </div>
        ))}
      </div>
      <div className="mv-eje">Ofertas recibidas</div>
      <Tabla
        titulo="Ver procesos por modalidad"
        campos={[
          "Modalidad",
          "Procesos",
          ...cantidades.map((_, i) => String(i)),
          "Sin dato",
        ]}
        filas={[...modalidades].map(([nombre, ps]) => [
          nombre,
          ps.length,
          ...cantidades.map(
            (_, i) => ps.filter((p) => p.ofertasRecibidas === i).length,
          ),
          ps.filter((p) => p.ofertasRecibidas === null).length,
        ])}
      />
    </Panel>
  );
}

function Proyectos({ datos, fuente }: Props) {
  const urls = new Map(
    datos.contratos.map((c) => [c.id, enlacePublico(c.url)]),
  );
  const proyectos = inversion.proyectos.filter((p) =>
    p.contratos.some((c) => urls.has(c)),
  );
  const sectores = [...Map.groupBy(proyectos, (p) => p.sector)].sort(
    (a, b) => b[1].length - a[1].length,
  );
  return (
    <Panel
      id="inversion"
      vista={null}
      titulo="Proyectos de inversión"
      fuente={`DNP · ${fuente}`}
    >
      <div className="mv-grande">{proyectos.length} proyectos BPIN</div>
      <p>
        Proyectos vinculados a contratos del corte, por sector. Un proyecto
        puede cubrir otras vigencias y otros gastos.
      </p>
      <div className="mv-sectores">
        {sectores.map(([nombre, grupo]) => (
          <details key={nombre} className="mv-regla">
            <summary>
              <span>{nombre}</span>
              <b>{grupo.length}</b>
              <span className="mv-medida">
                <i
                  style={{
                    width: `${(100 * grupo.length) / sectores[0][1].length}%`,
                  }}
                />
              </span>
            </summary>
            <ul>
              {grupo.map((p) => (
                <li key={p.bpin}>
                  BPIN {p.bpin}
                  {p.contratos.map(
                    (id) =>
                      urls.get(id) && (
                        <a
                          key={id}
                          href={urls.get(id)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {id} ↗
                        </a>
                      ),
                  )}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </Panel>
  );
}
