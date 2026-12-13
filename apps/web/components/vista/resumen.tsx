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
      className="block h-1.5 w-full rounded-full text-contratada"
      width="100%"
      height="6"
      viewBox="0 0 10000 8"
      preserveAspectRatio="none"
    >
      <rect width="10000" height="8" className="fill-tenue" />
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
      className="banda -mx-4 grid gap-4 px-4 py-5 sm:-mx-6 sm:px-6 sm:py-6"
      aria-labelledby="vc-dinero"
    >
      <header className="grid max-w-[45rem] gap-1.5">
        <h2
          id="vc-dinero"
          className="text-[28px] leading-[1.08] font-semibold tracking-[-.025em] sm:text-[34px]"
        >
          Balance del gasto
        </h2>
        <p className="text-[15px] leading-relaxed text-tinta-suave">
          Totales del corte completo · {contratos.length} contratos
        </p>
      </header>
      <dl
        className="grid gap-2.5 md:grid-cols-3 md:gap-4"
        aria-label="Montos reportados en pesos colombianos"
      >
        {etapas.map(({ nombre, valor, cantidad, porcentaje }, i) => (
          <div
            key={nombre}
            className="ficha-tonal grid min-w-0 grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1.5 md:grid-cols-1"
          >
            <dt className="flex items-center gap-2 text-[15px] leading-normal font-semibold tracking-[-.025em]">
              {i === 2 && (
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-ok"
                />
              )}
              {i === 0 ? "Contratado" : nombre}
            </dt>
            <dd
              data-monto
              className="cifra min-w-0 text-[clamp(17px,5vw,28px)] font-semibold break-words"
            >
              {valor === null ? "Sin reporte" : formatearCop(valor)}
            </dd>
            <dd className="col-span-full grid gap-1.5 text-[12px] leading-[1.45] text-tinta-suave">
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
        className="grid grid-cols-2 gap-3 border-t border-linea pt-3"
        aria-label="Brechas entre los montos reportados"
      >
        <div>
          <dt className="text-[12px] leading-[1.45] text-tinta-suave">
            Contratado menos facturado
          </dt>
          <dd className="cifra mt-1 text-[15px] font-semibold">
            {brecha(contratado.valor, facturado.valor)}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] leading-[1.45] text-tinta-suave">
            Facturado menos pagado
          </dt>
          <dd className="cifra mt-1 text-[15px] font-semibold">
            {brecha(facturado.valor, pagado.valor)}
          </dd>
        </div>
      </dl>
      <p className="text-[12px] leading-[1.45] text-tinta-suave">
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
    <figure className="min-w-0" aria-labelledby={id}>
      <figcaption className="mb-3 grid gap-1.5">
        <h3
          id={id}
          className="text-[15px] leading-normal font-semibold tracking-[-.025em]"
        >
          {titulo}
        </h3>
        <p className="text-[12px] leading-[1.45] text-tinta-suave">
          {mayores.length} con mayor valor contratado · COP
        </p>
      </figcaption>
      {mayores.length > 0 ? (
        <ol className="grid gap-3" aria-label={titulo}>
          {mayores.map((f) => (
            <li
              key={JSON.stringify([f.nit, f.nombre])}
              className="grid min-w-0 gap-1.5 border-t border-linea pt-3"
            >
              <div className="grid min-w-0 items-start gap-1.5 sm:grid-cols-[minmax(0,1fr)_max-content] sm:gap-3">
                <span className="min-w-0 text-[15px] leading-relaxed wrap-anywhere">
                  {f.nombre}
                </span>
                <strong className="cifra text-[15px] font-semibold whitespace-nowrap">
                  {formatearCop(f.valorCop)}
                </strong>
              </div>
              <Barra proporcion={proporcionBps(f.valorCop, maximo)} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[12px] leading-[1.45] text-tinta-suave">
          Sin montos publicados.
        </p>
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
    <section
      id="concentracion"
      className="grid gap-4"
      aria-labelledby="vc-concentracion"
    >
      <header className="grid max-w-[45rem] gap-1.5">
        <h2
          id="vc-concentracion"
          className="text-[28px] leading-[1.08] font-semibold tracking-[-.025em] sm:text-[34px]"
        >
          ¿Quién concentra el gasto?
        </h2>
        <p className="text-[15px] leading-relaxed text-tinta-suave">
          Valor contratado en una escala común para ambas gráficas.
        </p>
      </header>
      <div className="grid gap-6 md:grid-cols-2 md:gap-8">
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
