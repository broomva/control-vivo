import { formatearCop } from "@/lib/formato";
import { type Resultado, ROTULO_REGLAS } from "./reglas";

function Balance({ dato }: { dato: Resultado }) {
  const { regla, evaluados, marcados } = dato;
  if (evaluados === 0) return <span>Falta información</span>;
  if (regla === "FACTURA_DUPLICADA")
    return <span>Duplicados comprobados · {marcados}</span>;
  if (!marcados) return <span>Registros evaluados · {evaluados}</span>;
  return (
    <span>
      {marcados} de {evaluados} para revisión
    </span>
  );
}

export function Resultados({
  reglas,
  corte,
}: {
  reglas: Resultado[];
  corte?: string;
}) {
  if (!corte || !reglas.length)
    return (
      <span>La señal indica qué revisar. La decisión queda registrada.</span>
    );
  return (
    <>
      <button type="button" className="cv-abrir" popoverTarget="cv-reglas">
        {ROTULO_REGLAS} ↗
      </button>
      <aside
        className="cv-resultados"
        id="cv-reglas"
        popover="auto"
        aria-labelledby="cv-reglas-titulo"
      >
        <div className="cv-tapa">
          <small>SECOP II · Corte {corte}</small>
          <button
            type="button"
            popoverTarget="cv-reglas"
            popoverTargetAction="hide"
          >
            Cerrar ×
          </button>
        </div>
        <h3 id="cv-reglas-titulo">{ROTULO_REGLAS}</h3>
        <p>
          Estas señales corresponden al corte completo. Por sí solas no
          acreditan una irregularidad ni un bloqueo en SECOP.
        </p>
        {reglas.map((dato) => (
          <details key={dato.regla} open={dato.regla === "FACTURA_DUPLICADA"}>
            <summary>
              <strong>{dato.nombre}</strong>
              <Balance dato={dato} />
            </summary>
            {dato.regla === "FACTURA_DUPLICADA" &&
              dato.revisados !== undefined && (
                <small>Filas revisadas · {dato.revisados}</small>
              )}
            <p>{dato.descripcion}</p>
            {dato.evaluados === 0 && (
              <p className="cv-limite">
                La regla existe. El corte no trae el campo necesario para
                evaluarla.
              </p>
            )}
            {dato.motivo && <p>{dato.motivoCorto ?? dato.motivo}</p>}
            {dato.ejemplos.map((e) => (
              <div className="cv-caso" key={e.contrato}>
                <strong>
                  {e.entidad} · {e.proveedor}
                </strong>
                <p>{e.hechoCorto ?? e.hecho}</p>
                <small>
                  Firma {e.fecha} · Contrato por{" "}
                  <span className="cv-pesos">{formatearCop(e.valor)}</span> ·
                  SECOP II, corte {corte}
                </small>
                <a
                  href={e.fuente_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {e.contrato} ↗
                </a>
                <a
                  href={e.fuente.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Fuente de la señal ↗
                </a>
              </div>
            ))}
          </details>
        ))}
      </aside>
    </>
  );
}
