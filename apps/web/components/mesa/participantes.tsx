import Link from "next/link";
import type { Sismo } from "@/lib/atlas/sismo";
import { formatearPorcentaje, proporcionBps, sumarCop } from "@/lib/formato";
import { compradores } from "./indicadores";
import { Monto, Panel } from "./panel";

type Fila = {
  nit: string;
  nombre: string;
  valorCop: string;
  senales?: { detalle: string }[];
};

function Lista({
  filas,
  entidad = false,
  publico = false,
}: {
  filas: Fila[];
  entidad?: boolean;
  publico?: boolean;
}) {
  const mayores = filas.toSorted((a, b) =>
    BigInt(a.valorCop) > BigInt(b.valorCop)
      ? -1
      : BigInt(a.valorCop) < BigInt(b.valorCop)
        ? 1
        : 0,
  );
  const primeros = mayores.slice(0, 15);
  const total = sumarCop(...mayores.map((f) => f.valorCop));
  let acumulado = "0";
  const curva = mayores.map((f) => {
    acumulado = sumarCop(acumulado, f.valorCop);
    return proporcionBps(acumulado, total);
  });
  const cuota = curva[primeros.length - 1];
  if (!primeros.length || total === "0") return <p>Sin montos publicados.</p>;
  const punto = (i: number) =>
    `${((i + 1) * 400) / curva.length},${78 - curva[i] * 0.0076}`;
  function fila(f: Fila) {
    const nombre = f.nombre || "Sin nombre publicado";
    return (
      <li key={JSON.stringify([f.nit, f.nombre])}>
        <div>
          {entidad && f.nombre ? (
            <Link
              href={
                publico
                  ? `/vista?entidad=${encodeURIComponent(f.nombre)}#actores`
                  : `/mesa/atlas?vista=ontologia&entidad=${encodeURIComponent(f.nombre)}`
              }
              prefetch={false}
            >
              {nombre} ↗
            </Link>
          ) : (
            <span>{nombre}</span>
          )}
          <Monto valor={f.valorCop} />
        </div>
        <span className="mv-medida">
          <i
            style={{
              width: `${proporcionBps(f.valorCop, primeros[0].valorCop) / 100}%`,
            }}
          />
        </span>
        {f.senales && f.senales.length > 0 && (
          <details>
            <summary>Señales publicadas · {f.senales.length}</summary>
            {f.senales.map((s) => (
              <p key={s.detalle}>{s.detalle}</p>
            ))}
          </details>
        )}
      </li>
    );
  }
  return (
    <>
      <div className="mv-grande">{formatearPorcentaje(cuota)}</div>
      <p>
        Participación de {entidad ? "las" : "los"} {primeros.length} de mayor
        valor sobre <Monto valor={total} /> de {filas.length}{" "}
        {entidad ? "entidades" : "proveedores jurídicos"}.
      </p>
      <div className="mv-curva">
        <svg
          viewBox="0 0 400 80"
          aria-label={`Participación acumulada en orden descendente. ${primeros.length} concentran ${formatearPorcentaje(cuota)} del valor.`}
          role="img"
        >
          <path d="M0 78H400 M0 40H400 M0 2H400" stroke="var(--linea)" />
          <path
            d={`M0 78 L${curva.map((_, i) => punto(i)).join(" ")} V78Z`}
            fill="currentColor"
            fillOpacity=".08"
          />
          <polyline
            points={`0,78 ${curva.map((_, i) => punto(i)).join(" ")}`}
            stroke="currentColor"
            strokeWidth="2"
            fill="none"
          />
          <circle
            cx={(primeros.length * 400) / curva.length}
            cy={78 - cuota * 0.0076}
            r="4"
            fill="currentColor"
          />
        </svg>
        <div className="mv-eje">
          Participación acumulada<span>{filas.length}</span>
        </div>
      </div>
      <ol className="mv-ranking">{primeros.slice(0, 3).map(fila)}</ol>
      {primeros.length > 3 && (
        <details className="mv-tabla">
          <summary>Ver hasta el puesto {primeros.length}</summary>
          <ol className="mv-ranking" start={4}>
            {primeros.slice(3).map(fila)}
          </ol>
        </details>
      )}
    </>
  );
}

export function Participantes({
  datos,
  fuente,
  publico = false,
}: {
  datos: Sismo;
  fuente: string;
  publico?: boolean;
}) {
  const entidades = compradores(datos.contratos);
  return (
    <>
      <Panel
        id="proveedores"
        clase="mv-seis"
        titulo="Proveedores por valor contratado"
        fuente={`${fuente} · RUES`}
        vista={publico ? null : "ontologia"}
      >
        <Lista filas={datos.proveedores} />
      </Panel>
      <Panel
        id="entidades"
        clase="mv-seis"
        titulo="Entidades por valor contratado"
        fuente={fuente}
        vista={publico ? null : "ontologia"}
      >
        <Lista filas={entidades} entidad publico={publico} />
      </Panel>
    </>
  );
}
