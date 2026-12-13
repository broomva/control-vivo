import type { CSSProperties } from "react";

import type { Albergue } from "./datos";

export function Grafo({ albergue }: { albergue: Albergue }) {
  const nodos = [
    [
      "Entidad",
      albergue?.entidad ?? "Entidad contratante",
      "M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4",
    ],
    [
      "Proveedor",
      albergue?.proveedor ?? "Registro público",
      "M3 21h18M6 21V4h12v17M10 8h4m-4 4h4m-4 4h4",
    ],
    [
      "Valor contratado",
      albergue?.monto ?? "Consultar contrato",
      "M12 2v20m4-15h-6a3 3 0 000 6h4a3 3 0 010 6H8",
    ],
    [
      "Regla de cupo",
      "Verificar el rubro y su tope",
      "M4 17a9 9 0 1116 0M12 13l4-5",
    ],
    [
      "Regla de asignación",
      "Verificar al proveedor",
      "M4 5l8-3 8 3v7q0 6-8 10-8-4-8-10zM8 11l3 3 5-5",
    ],
    [
      "Regla de pago",
      "Exigir el recibido",
      "M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3",
    ],
  ] as const;

  return (
    <div className="cv-grafo">
      <svg
        className="cv-hilos"
        aria-hidden="true"
        viewBox="0 0 1000 300"
        preserveAspectRatio="none"
      >
        {nodos.map(([titulo], i) => {
          const x = i < 3 ? 390 : 610;
          const fin = i < 3 ? 285 : 715;
          const y = (i % 3) - 1;
          return (
            <path
              key={titulo}
              pathLength="1"
              style={{ "--i": i } as CSSProperties}
              d={`M${x} ${150 + 36 * y} C${(x + fin) / 2} ${150 + 36 * y} ${(x + fin) / 2} ${150 + 100 * y} ${fin} ${150 + 100 * y}`}
            />
          );
        })}
      </svg>
      <div className="cv-cristal cv-compra">
        <small>{albergue ? "Contrato" : "Compra"}</small>
        <strong>
          {albergue ? "Albergue temporal" : "Gasto de emergencia"}
        </strong>
        <div className="cv-carga" />
        {albergue && (
          <a href={albergue.enlace} target="_blank" rel="noreferrer">
            Ver en SECOP II ↗
          </a>
        )}
        <i data-guia="" />
      </div>
      {nodos.map(([titulo, texto, trazo], i) => (
        <div
          key={titulo}
          className="cv-cristal cv-nodo"
          style={
            {
              "--i": i,
              gridRow: (i % 3) + 1,
              gridColumn: i < 3 ? 1 : 3,
            } as CSSProperties
          }
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d={trazo} />
          </svg>
          <div>
            <small>{titulo}</small>
            <strong>{texto}</strong>
          </div>
        </div>
      ))}
    </div>
  );
}

const controles = [
  [
    "Proveedor",
    "Contrasto registros públicos. Las señales son hechos que requieren revisión, nunca acusaciones.",
  ],
  [
    "Precio",
    "Si hay referencias, comparo el precio con otras compras públicas.",
  ],
  [
    "Factura duplicada",
    "Si presentan la misma factura otra vez, Control Vivo bloquea el duplicado.",
  ],
  ["Entrega", "Otra persona confirma cuánto recibió y deja constancia."],
  ["Pago", "Control Vivo solo libera el pago por lo recibido."],
] as const;
export function Controles() {
  return (
    <ol className="cv-controles">
      {controles.map(([titulo, texto]) => (
        <li className="cv-cristal" key={titulo} data-accion="">
          <i data-guia="" />
          <div>
            <strong>{titulo}</strong>
            <p>{texto}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
