import {
  descripcion,
  explicaciones,
  limiteLegible,
  nombreRubro,
} from "@/lib/atlas/reproduccion";
import type { Evaluacion, Reproduccion } from "@/lib/atlas/sismo";

export function Comparar({
  activo,
  cambiar,
}: {
  activo: boolean;
  cambiar: (activo: boolean) => void;
}) {
  return (
    <div className="capas">
      <button
        type="button"
        aria-pressed={!activo}
        onClick={() => cambiar(false)}
      >
        Lo que ve hoy el Estado
      </button>
      <button type="button" aria-pressed={activo} onClick={() => cambiar(true)}>
        Lo que vería con Control Vivo
      </button>
    </div>
  );
}
export function Alcance({ motor }: { motor: Reproduccion }) {
  return (
    <details className="alcance nota">
      <summary>Simulación con parámetros de demostración · Ver límites</summary>
      <p>
        En todo el corte, {motor.totales.revision.soloPorDatoNoPublico.n}{" "}
        contratos pasarían a revisión únicamente por falta de datos públicos.
        Las decisiones del ejercicio no son actuaciones de las entidades.
      </p>
      {motor.limites.map((l) => (
        <p key={l}>{limiteLegible(l)}</p>
      ))}
      <small>Motor {motor.motorCommit.slice(0, 7)}</small>
    </details>
  );
}
export function Resultado({
  evaluacion: e,
  motor,
}: {
  evaluacion: Evaluacion;
  motor: Reproduccion;
}) {
  return (
    <div className="resultado">
      <strong>Simulación · {descripcion(e)}</strong> · {nombreRubro(e.rubro)}
      {explicaciones(e, motor).map((texto, i) => (
        <p key={e.alertas[i] ?? texto}>{texto}</p>
      ))}
    </div>
  );
}
