import { formatearCop } from "@/lib/formato";

function valorTexto(llave: string, valor: unknown): string {
  if (typeof valor === "string" && /Cop$/.test(llave)) {
    return formatearCop(valor);
  }
  if (typeof valor === "string") {
    return valor;
  }
  return JSON.stringify(valor);
}

/** Pares llave → valor de los datos de una acción o alerta. */
export function ListaDatos({ datos }: { datos: Record<string, unknown> }) {
  const pares = Object.entries(datos ?? {});
  if (pares.length === 0) {
    return null;
  }
  return (
    <dl className="grid grid-cols-[minmax(8rem,max-content)_1fr] gap-x-4 gap-y-1 text-sm">
      {pares.map(([llave, valor]) => (
        <div key={llave} className="contents">
          <dt className="font-mono text-[12px] text-tinta-tenue">{llave}</dt>
          <dd className="cifra break-all text-tinta">
            {valorTexto(llave, valor)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
