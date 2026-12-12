"use client";
import { useState } from "react";
import type { Detalle } from "@/lib/atlas/datos";
import { ubicacion } from "@/lib/atlas/territorio";
import { formatearCop as cop, sumarCop } from "@/lib/formato";
import limites from "@/public/geo/colombia.json";

const capas = ["Emergencia", "Proveedores", "Incidentes"];
const lugares = Object.entries(limites);
export function Emergencia({ detalle }: { detalle: Detalle }) {
  const [capa, cambiar] = useState(capas[0]);
  const [elegido, elegir] = useState("");
  const incidentes = capa === capas[2];
  const compras = detalle?.asignaciones ?? [];
  const alertas = detalle?.alertas ?? [];
  const necesidades = detalle?.necesidades ?? [];
  const municipios = [
    ...new Set(
      incidentes
        ? alertas.map((a) => a.municipio ?? "Sin ubicación")
        : [
            ...compras.map((a) => a.municipio),
            ...necesidades.map((n) => n.municipio),
          ],
    ),
  ];
  const municipio = municipios.includes(elegido)
    ? elegido
    : (municipios.find((m) => ubicacion(m)) ?? municipios[0]);
  const asignadas = compras.filter((a) => a.municipio === municipio);
  const puntos = municipios.filter((m) => ubicacion(m));
  const porLugar = (m: string) =>
    alertas.filter((a) => (a.municipio ?? "Sin ubicación") === m);
  return (
    <>
      <div className="herramientas">
        <div className="capas">
          {capas.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={capa === c}
              onClick={() => cambiar(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <span>Ubicaciones ilustrativas · Datos ficticios</span>
      </div>
      <div className="escena">
        <div className="mapa trama">
          <svg
            role="img"
            viewBox="-8 0 510 574"
            aria-label="Colombia por departamento"
          >
            {lugares.map(([d, path]) => (
              <path key={d} d={path} fill="var(--tenue)" />
            ))}
            {puntos.map((m) => {
              const punto = ubicacion(m);
              if (!punto) return null;
              const niveles = porLugar(m).map((a) => a.nivel);
              const clase = incidentes
                ? niveles.includes("bloqueo")
                  ? "bloqueo"
                  : niveles.includes("revision")
                    ? "revision"
                    : ""
                : "ok";
              return (
                // biome-ignore lint/a11y/useSemanticElements: El mapa usa controles en coordenadas SVG.
                <circle
                  key={m + capa}
                  role="button"
                  tabIndex={0}
                  aria-label={m}
                  className={clase}
                  cx={punto.x}
                  cy={punto.y}
                  r={municipio === m ? 9 : 6}
                  fill="currentColor"
                  onClick={() => elegir(m)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      elegir(m);
                    }
                  }}
                >
                  <title>{m}</title>
                </circle>
              );
            })}
          </svg>
        </div>
        <aside className="panel">
          <div key={capa} className="entrada">
            <div className="ceja">{capa}</div>
            <h2>{municipio ?? "Sin registros"}</h2>
            {municipio && (
              <>
                <p className="nota">
                  {incidentes
                    ? `${porLugar(municipio).length} alertas · El punto indica el nivel más alto.`
                    : `${cop(sumarCop(...asignadas.map((a) => a.montoCop)))} asignados`}
                </p>
                <select
                  aria-label="Municipio"
                  value={municipio}
                  onChange={(e) => elegir(e.target.value)}
                >
                  {municipios.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                {!ubicacion(municipio) && (
                  <p className="nota">Sin coordenadas verificables.</p>
                )}
                <ul className="lista">
                  {incidentes
                    ? porLugar(municipio).map((a) => (
                        <li key={a.id} className={a.nivel}>
                          {a.codigo} · {a.nivel} · {a.estado}
                        </li>
                      ))
                    : asignadas.map((a) => (
                        <li key={a.asignacionId}>
                          <strong>
                            {capa === capas[1]
                              ? detalle?.proveedores.find(
                                  (p) => p.proveedorId === a.proveedorId,
                                )?.nombre
                              : detalle?.actores.find(
                                  (p) => p.actorId === a.actorId,
                                )?.nombre}
                          </strong>
                          <p>
                            {a.concepto} · {cop(a.montoCop)}
                          </p>
                        </li>
                      ))}
                  {capa === capas[0] &&
                    necesidades
                      .filter((n) => n.municipio === municipio)
                      .map((n) => (
                        <li key={n.concepto + n.unidad}>
                          {n.concepto} · {n.cantidadCubierta} de{" "}
                          {n.cantidadNecesaria} {n.unidad} en compras previstas
                          · {n.actores.map((a) => a.nombre).join(", ")}
                        </li>
                      ))}
                </ul>
              </>
            )}
            {capa === capas[1] && (
              <p className="nota">
                Ubicación de las compras atendidas por cada proveedor.
              </p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
