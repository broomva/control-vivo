import type { CSSProperties, ReactNode } from "react";
import type { Albergue, Corte } from "./datos";

const iconos = {
  entidad: "M3 9h18L12 3 3 9Zm2 10V12m5 7V12m4 7V12m5 7V12M2 21h20",
  proveedor: "M3 21h18M6 21V4h12v17M10 8h4m-4 4h4m-4 4h4",
  valor: "M12 2v20m4-15h-6a3 3 0 000 6h4a3 3 0 010 6H8",
  cupo: "M4 17a9 9 0 1116 0M12 13l4-5",
  regla: "M4 5l8-3 8 3v7q0 6-8 10-8-4-8-10zM8 11l3 3 5-5",
  nota: "M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3",
  leer: "M2 12Q12 -4 22 12Q12 28 2 12ZM15 12a3 3 0 11-6 0 3 3 0 016 0",
  ensayo: "M8 4v16l12-8z",
  candado: "M5 11h14v10H5zM8 11V7a4 4 0 018 0v4m-4 4v2",
  fuente: "M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4",
};
type Nodo = {
  nombre: string;
  valor: string;
  detalle?: string;
  origen?: ReactNode;
  icono: keyof typeof iconos;
  tono?: "alerta" | "bloqueo" | "verde" | "ia";
};
function Icono({
  tipo,
  guia = false,
}: {
  tipo: Nodo["icono"];
  guia?: boolean;
}) {
  return (
    <i data-guia={guia ? "" : undefined} aria-hidden="true">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d={iconos[tipo]} />
      </svg>
    </i>
  );
}

function Estado({ tono }: Pick<Nodo, "tono">) {
  return (
    <span className="cv-estado" aria-hidden="true">
      {tono === "bloqueo" || tono === "alerta" ? "!" : "✓"}
    </span>
  );
}

// El orden de lectura es también el recorrido del agente. Cada rama
// termina en el centro de su fila, incluso si cambia la cantidad de fuentes.
function Red({
  izquierda,
  derecha,
  children,
}: {
  izquierda: Nodo[];
  derecha: Nodo[];
  children: ReactNode;
}) {
  const nodos = [...izquierda, ...derecha];
  return (
    <div
      className="cv-red"
      style={{ "--cantidad": nodos.length } as CSSProperties}
    >
      <svg
        className="cv-hilos"
        aria-hidden="true"
        viewBox="0 0 1000 400"
        preserveAspectRatio="none"
      >
        {nodos.map(({ nombre, tono }, i) => {
          const izq = i < izquierda.length;
          const fila = izq ? i : i - izquierda.length;
          const total = izq ? izquierda.length : derecha.length;
          const y = ((fila + 0.5) * 400) / total;
          const x = izq ? 306 : 694;
          const fin = izq ? 398 : 602;
          const medio = (x + fin) / 2;
          const centro = 158 + y * 0.21;
          const d = izq
            ? `M${x} ${y} C${medio} ${y} ${medio} ${centro} ${fin} ${centro}`
            : `M${fin} ${centro} C${medio} ${centro} ${medio} ${y} ${x} ${y}`;
          return (
            <g
              key={nombre}
              data-tono={tono}
              style={{ "--i": i } as CSSProperties}
            >
              <path className="cv-via" d={d} />
              <path className="cv-hilo" pathLength="1" d={d} />
              <path className="cv-pulso" pathLength="1" d={d} />
            </g>
          );
        })}
      </svg>
      {[izquierda, derecha].map((grupo, lado) => (
        <div key={lado === 0 ? "entrada" : "salida"} className="cv-lado">
          {grupo.map(({ nombre, valor, detalle, icono, tono, origen }, j) => {
            const i = lado === 0 ? j : j + izquierda.length;
            return (
              <div
                className="cv-cristal cv-nodo"
                key={nombre}
                data-accion=""
                data-tono={tono}
                style={{ "--i": i } as CSSProperties}
              >
                <span data-guia="" aria-hidden="true" />
                <Icono tipo={icono} />
                <div>
                  <small>
                    {nombre} {origen && <span>{origen}</span>}
                  </small>
                  <strong>{valor}</strong>
                  {detalle && <p>{detalle}</p>}
                </div>
                <Estado tono={tono} />
              </div>
            );
          })}
        </div>
      ))}
      <div className="cv-centro">{children}</div>
    </div>
  );
}

export function Plan({
  albergue,
  corte,
}: {
  albergue: Albergue;
  corte?: string;
}) {
  if (!albergue)
    return (
      <div className="cv-vacio">
        Consultar fuentes en el Atlas
        <i data-guia="" />
      </div>
    );
  return (
    <Red
      izquierda={albergue.fuentes.map((f) => ({
        nombre: f.nombre,
        valor: f.monto,
        icono: "fuente",
        tono: "ia",
      }))}
      derecha={[
        {
          nombre: "Entidad contratante",
          valor: albergue.entidad,
          icono: "entidad",
        },
        {
          nombre: "Valor contratado",
          valor: albergue.monto,
          icono: "valor",
          tono: "verde",
        },
      ]}
    >
      <div className="cv-cristal cv-compra">
        <small>Destino de los recursos</small>
        <strong>Albergue temporal</strong>
        <div className="cv-carga" />
        <a href={albergue.enlace} target="_blank" rel="noopener noreferrer">
          Consultar contrato ↗
        </a>
        {corte && <small>SECOP II · corte {corte}</small>}
      </div>
    </Red>
  );
}

export function Grafo({
  albergue,
  corte,
}: {
  albergue: Albergue;
  corte?: string;
}) {
  const registro = albergue?.matricula;
  const fuentes = albergue?.fuentes ?? [];
  const secop = albergue ? "SECOP II" : undefined;
  return (
    <Red
      izquierda={[
        {
          nombre: "Entidad",
          origen: secop,
          valor: albergue?.entidad ?? "Entidad contratante",
          icono: "entidad",
        },
        {
          nombre: "Proveedor",
          origen: registro ? (
            <a href={registro.fuente} target="_blank" rel="noopener noreferrer">
              RUES · corte del {registro.corte} ↗
            </a>
          ) : (
            secop
          ),
          valor: albergue?.proveedor ?? "Registro público",
          detalle: registro
            ? registro.sinSenales
              ? "Matrícula activa. Sin señales en el corte."
              : "Matrícula activa."
            : undefined,
          icono: "proveedor",
        },
        {
          nombre: "Fuentes",
          origen: secop,
          valor: fuentes.map((f) => f.nombre).join(" y ") || "Financiación",
          detalle: fuentes.map((f) => f.monto).join(" + "),
          icono: "valor",
        },
      ]}
      derecha={[
        {
          nombre: "Modalidad",
          origen: secop,
          valor: albergue?.modalidad ?? "Forma de contratación",
          detalle: albergue
            ? [albergue.justificacion, `Firma del ${albergue.fecha}`]
                .filter(Boolean)
                .join(". ")
            : undefined,
          icono: "nota",
        },
        {
          nombre: "Presupuesto",
          valor: "Límite de gasto",
          icono: "cupo",
          tono: "ia",
        },
        {
          nombre: "Regla de pago",
          valor: "Solo se paga lo recibido",
          icono: "regla",
          tono: "ia",
        },
      ]}
    >
      <div className="cv-cristal cv-compra">
        <small>
          {albergue ? (
            <>
              Contrato{" "}
              <a
                href={albergue.enlace}
                target="_blank"
                rel="noopener noreferrer"
              >
                {albergue.id} ↗
              </a>
            </>
          ) : (
            "Compra"
          )}
        </small>
        <strong>
          {albergue ? "Albergue temporal" : "Gasto de emergencia"}
        </strong>
        {albergue && <b>{albergue.monto}</b>}
        <div className="cv-carga" />
        <small>
          {albergue && corte
            ? `SECOP II · corte ${corte}`
            : "Datos y reglas aplicables"}
        </small>
      </div>
    </Red>
  );
}

export function Ronda({
  corte,
  children,
}: {
  corte: Corte;
  children: ReactNode;
}) {
  return (
    <Red
      izquierda={[
        {
          nombre: "Lee",
          valor: "Gastos, límites y avisos",
          detalle: corte?.senal
            ? `En el corte, ${corte.senal.cantidad} proveedores con registro desde el sismo.`
            : "Compara con la ronda anterior.",
          icono: "leer",
          tono: "ia",
        },
        {
          nombre: "Ensaya",
          valor: "Simula la nota",
          detalle: "Solo si algo cambió desde la última ronda.",
          icono: "ensayo",
          tono: "alerta",
        },
      ]}
      derecha={[
        {
          nombre: "Escribe",
          valor: "Nota de control",
          detalle:
            "Si la regla lo permite, deja el cambio y su fuente en la Mesa.",
          icono: "nota",
          tono: "verde",
        },
        {
          nombre: "Decisión humana",
          valor: "No mueve dinero",
          detalle: "Una persona autoriza el pago.",
          icono: "candado",
        },
      ]}
    >
      {children}
    </Red>
  );
}

const controles: Nodo[] = [
  {
    nombre: "Proveedor",
    valor: "Registros públicos",
    detalle: "Las señales orientan la revisión. No son acusaciones.",
    icono: "proveedor",
    tono: "alerta",
  },
  {
    nombre: "Precio",
    valor: "Compras comparables",
    detalle:
      "Si hay referencias, comparo el precio con otras compras públicas.",
    icono: "valor",
    tono: "ia",
  },
  {
    nombre: "Factura duplicada",
    valor: "Levanta la alerta si se repite",
    detalle:
      "Se verifica el CUFE o la combinación de emisor, número y tipo y levanta la alerta para que la entidad competente actúe (Contraloría, Procuraduría, acción popular o medida cautelar, según el caso).",
    icono: "nota",
    tono: "bloqueo",
  },
  {
    nombre: "Entrega",
    valor: "Otra persona verifica",
    detalle: "Confirma cuánto recibió y deja constancia.",
    icono: "regla",
    tono: "ia",
  },
  {
    nombre: "Pago",
    valor: "Solo lo recibido",
    detalle: "La regla limita el pago al valor confirmado.",
    icono: "candado",
    tono: "verde",
  },
];

function Recorrido({ pasos }: { pasos: Nodo[] }) {
  return (
    <ol className="cv-recorrido">
      {pasos.map(({ nombre, valor, detalle, icono, tono }, i) => (
        <li
          key={nombre}
          data-accion=""
          data-tono={tono}
          style={{ "--i": i } as CSSProperties}
        >
          <Icono tipo={icono} guia />
          <div className="cv-cristal">
            <small>{nombre}</small>
            <strong>{valor}</strong>
            <p>{detalle}</p>
            <Estado tono={tono} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Controles() {
  return <Recorrido pasos={controles} />;
}

export function Trazabilidad({ albergue }: { albergue: Albergue }) {
  return (
    <Recorrido
      pasos={[
        {
          nombre: "Asignación",
          valor: "Gasto y límite",
          detalle: "Control Vivo · la Mesa registra la decisión.",
          icono: "cupo",
        },
        {
          nombre: "Contrato",
          valor: albergue?.monto ?? "Valor contratado",
          detalle: "SECOP II · valor del contrato firmado.",
          icono: "nota",
          tono: "ia",
        },
        {
          nombre: "Factura",
          valor: albergue?.facturado ?? "Sin reporte",
          detalle: "SECOP II · total facturado según el contrato.",
          icono: "valor",
          tono: "ia",
        },
        {
          nombre: "Recibido",
          valor: "Constancia",
          detalle: "Control Vivo · cantidad que confirma quien recibe.",
          icono: "regla",
        },
        {
          nombre: "Pago",
          valor: albergue?.pagado ?? "Sin reporte",
          detalle: "SECOP II · total pagado según el contrato.",
          icono: "candado",
          tono: "ia",
        },
      ]}
    />
  );
}
