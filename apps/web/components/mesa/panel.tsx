import Link from "next/link";
import type { ReactNode } from "react";
import { formatearCop } from "@/lib/formato";

type Vista = "fondo" | "cobertura" | "ontologia" | "espina";
export function Pie({
  fuente,
  vista = "fondo",
}: {
  fuente: string;
  vista?: Vista | null;
}) {
  return (
    <footer className="mv-pie">
      <span>{fuente}</span>
      {vista && (
        <Link prefetch={false} href={`/mesa/atlas?vista=${vista}`}>
          Ver detalle <span aria-hidden="true">↗</span>
        </Link>
      )}
    </footer>
  );
}

function corto(cop: string) {
  const pesos = BigInt(cop);
  if (pesos < 1000000n) return formatearCop(cop);
  const miles = pesos >= 1000000000n;
  const decimas = pesos / (miles ? 100000000n : 100000n);
  return `${formatearCop(String(decimas / 10n))},${decimas % 10n} ${miles ? "mil M" : "M"}`;
}

export function Monto({ valor }: { valor: string }) {
  return (
    <span title={formatearCop(valor)}>
      <span aria-hidden="true">{corto(valor)}</span>
      <span className="sr-only">{formatearCop(valor)}</span>
    </span>
  );
}

export function Panel({
  id,
  titulo,
  fuente,
  vista,
  clase = "",
  children,
}: {
  id: string;
  titulo: string;
  fuente: string;
  vista?: Vista | null;
  clase?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`mv-${id}`}
      className={`mv-panel ${clase}`}
    >
      <h2 className="mv-titulo" id={`mv-${id}`}>
        {titulo}
      </h2>
      {children}
      <Pie fuente={fuente} vista={vista} />
    </section>
  );
}

export function Tabla({
  titulo,
  campos,
  filas,
}: {
  titulo: string;
  campos: string[];
  filas: ReactNode[][];
}) {
  return (
    <details className="mv-tabla">
      <summary>{titulo}</summary>
      <div>
        <table>
          <thead>
            <tr>
              {campos.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map(([nombre, ...resto]) => (
              <tr key={String(nombre)}>
                <th scope="row">{nombre}</th>
                {resto.map((celda, i) => (
                  <td key={campos[i + 1]}>{celda}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
