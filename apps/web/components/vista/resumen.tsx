import { compradores, embudo } from "@/components/mesa/indicadores";
import type { Sismo } from "@/lib/atlas/sismo";
import {
  formatearCop,
  formatearPorcentaje,
  mayorCop,
  proporcionBps,
} from "@/lib/formato";

export function Barra({ proporcion }: { proporcion: number }) {
  return (
    <svg
      aria-hidden="true"
      className="vc-barra"
      viewBox="0 0 10000 8"
      preserveAspectRatio="none"
    >
      <rect width="10000" height="8" className="vc-carril" />
      <rect width={proporcion} height="8" fill="currentColor" />
    </svg>
  );
}

export function Resumen({ contratos }: Pick<Sismo, "contratos">) {
  const etapas = embudo(contratos);
  const [contratado, facturado, pagado] = etapas;
  const maximo = etapas.reduce(
    (max, { valor }) => mayorCop(max, valor ?? "0"),
    "0",
  );
  const brecha = (a: string | null, b: string | null) =>
    a === null || b === null
      ? "Sin reporte"
      : formatearCop(String(BigInt(a) - BigInt(b)));

  return (
    <section
      id="dinero"
      className="vc-panel vc-balance"
      aria-labelledby="vc-dinero"
    >
      <header className="vc-encabezado">
        <h2 id="vc-dinero">Balance del gasto</h2>
        <p>Totales del corte completo · {contratos.length} contratos</p>
      </header>
      <dl
        className="vc-kpis"
        aria-label="Montos reportados en pesos colombianos"
      >
        {etapas.map(({ nombre, valor, cantidad, porcentaje }, i) => (
          <div key={nombre}>
            <dt>{i === 0 ? "Contratado" : nombre}</dt>
            <dd className="vc-monto">
              {valor === null ? "Sin reporte" : formatearCop(valor)}
            </dd>
            <dd className="vc-avance">
              <Barra
                proporcion={valor === null ? 0 : proporcionBps(valor, maximo)}
              />
              {i === 0
                ? "Valor firmado"
                : `${porcentaje === null ? "Sin proporción" : `${formatearPorcentaje(porcentaje)} del valor contratado`} · ${cantidad} con reporte`}
            </dd>
          </div>
        ))}
      </dl>
      <dl
        className="vc-brechas"
        aria-label="Brechas entre los montos reportados"
      >
        <div>
          <dt>Contratado menos facturado</dt>
          <dd>{brecha(contratado.valor, facturado.valor)}</dd>
        </div>
        <div>
          <dt>Facturado menos pagado</dt>
          <dd>{brecha(facturado.valor, pagado.valor)}</dd>
        </div>
      </dl>
      <p className="vc-nota">
        Las diferencias comparan los totales publicados. Pueden reflejar
        reportes incompletos.
      </p>
    </section>
  );
}

type Fila = { nit: string; nombre: string; valorCop: string };

function Ranking({
  filas,
  titulo,
  id,
  maximo,
}: {
  filas: Fila[];
  titulo: string;
  id: string;
  maximo: string;
}) {
  const mayores = filas
    .filter((f) => f.nombre && BigInt(f.valorCop) > 0n)
    .toSorted((a, b) => {
      const x = BigInt(a.valorCop);
      const y = BigInt(b.valorCop);
      return x === y
        ? a.nombre.localeCompare(b.nombre, "es-CO")
        : x > y
          ? -1
          : 1;
    })
    .slice(0, 5);
  return (
    <figure className="vc-panel vc-ranking" aria-labelledby={id}>
      <figcaption className="vc-encabezado">
        <h3 id={id}>{titulo}</h3>
        <p>{mayores.length} con mayor valor contratado · COP</p>
      </figcaption>
      {mayores.length > 0 ? (
        <ol aria-label={titulo}>
          {mayores.map((f) => (
            <li key={JSON.stringify([f.nit, f.nombre])}>
              <div>
                <span>{f.nombre}</span>
                <strong>{formatearCop(f.valorCop)}</strong>
              </div>
              <Barra proporcion={proporcionBps(f.valorCop, maximo)} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="vc-nota">Sin montos publicados.</p>
      )}
    </figure>
  );
}

export function Concentracion({ datos }: { datos: Sismo }) {
  const entidades = compradores(datos.contratos);
  const maximo = [...entidades, ...datos.proveedores].reduce(
    (max, fila) => (fila.nombre ? mayorCop(max, fila.valorCop) : max),
    "0",
  );
  return (
    <section id="concentracion" aria-labelledby="vc-concentracion">
      <div className="vc-encabezado">
        <h2 id="vc-concentracion">¿Quién concentra el gasto?</h2>
        <p>Valor contratado en una escala común para ambas gráficas.</p>
      </div>
      <div className="vc-rankings">
        <Ranking
          id="entidades"
          titulo="Entidades"
          filas={entidades}
          maximo={maximo}
        />
        <Ranking
          id="proveedores"
          titulo="Proveedores jurídicos"
          filas={datos.proveedores}
          maximo={maximo}
        />
      </div>
    </section>
  );
}
