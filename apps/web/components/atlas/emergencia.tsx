"use client";
import Link from "next/link";
import { useState } from "react";
import type { Detalle } from "@/lib/atlas/datos";
import { normalizar, ubicacion } from "@/lib/atlas/territorio";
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
  // El registro usa mayúsculas DIVIPOLA y las compras admiten texto libre.
  const nombres = incidentes
    ? alertas.map((a) => a.municipio ?? "Sin ubicación")
    : [
        ...compras.map((a) => a.municipio),
        ...(capa === "Emergencia" ? necesidades.map((n) => n.municipio) : []),
      ];
  const lugaresPorClave = new Map<string, string>();
  for (const nombre of nombres) {
    const clave = normalizar(nombre);
    if (!lugaresPorClave.has(clave)) lugaresPorClave.set(clave, nombre);
  }
  const municipios = [...lugaresPorClave.values()];
  const destacado =
    capa === "Emergencia"
      ? necesidades.find((n) => n.variosActores || n.sobrecobertura)?.municipio
      : undefined;
  const municipio =
    lugaresPorClave.get(normalizar(elegido)) ??
    (destacado && lugaresPorClave.get(normalizar(destacado))) ??
    municipios.find((m) => ubicacion(m)) ??
    municipios[0];
  const coincide = (m: string) => normalizar(m) === normalizar(municipio ?? "");
  const asignadas = compras.filter((a) => coincide(a.municipio));
  const puntos = municipios.filter((m) => ubicacion(m));
  const porLugar = (m: string) =>
    alertas.filter(
      (a) => normalizar(a.municipio ?? "Sin ubicación") === normalizar(m),
    );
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
        {puntos.length > 0 && <span>Ubicaciones ilustrativas</span>}
      </div>
      <div className="escena">
        <div className="mapa trama">
          {puntos.length === 0 ? (
            <div
              className="grid min-h-48 place-content-center gap-2 p-6 text-center lg:min-h-80"
              aria-live="polite"
            >
              <h2>
                {municipios.length
                  ? "Sin coordenadas verificables"
                  : "Sin registros para ubicar"}
              </h2>
              <p className="mx-auto max-w-sm text-sm text-tinta-suave">
                {municipios.length
                  ? "El mapa no puede ubicar estos registros. Selecciona un municipio para consultar el detalle."
                  : incidentes
                    ? "No hay alertas en esta lectura de la Mesa."
                    : "Esta capa todavía no tiene registros de la Mesa."}
              </p>
              <Link
                className="inline-flex min-h-11 items-center justify-center underline"
                href="/atlas?vista=territorio"
                prefetch={false}
              >
                Ver sedes de contratación en SECOP ↗
              </Link>
            </div>
          ) : (
            <>
              {/* biome-ignore lint/a11y/useSemanticElements: Los botones del mapa requieren un grupo SVG, no un fieldset HTML. */}
              <svg
                role="group"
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
                      aria-pressed={municipio === m}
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
            </>
          )}
        </div>
        <aside className="panel">
          <div key={capa} className="entrada">
            <div className="ceja">{capa}</div>
            <h2>{municipio ?? "Sin registros"}</h2>
            {municipio && (
              <>
                <p className="nota">
                  {incidentes
                    ? `${porLugar(municipio).length} alertas${ubicacion(municipio) ? " · El punto indica el nivel más alto." : ""}`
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
                {puntos.length > 0 && !ubicacion(municipio) && (
                  <p className="nota">Sin coordenadas verificables.</p>
                )}
                <ul className="lista">
                  {capa === "Emergencia" &&
                    necesidades
                      .filter((n) => coincide(n.municipio))
                      .map((n) => (
                        <li key={n.necesidadId}>
                          <strong>{n.concepto}</strong>
                          <p>
                            {cantidad(n.cantidadCubierta)} de{" "}
                            {cantidad(n.cantidadNecesaria)} {n.unidad} en
                            compras previstas
                          </p>
                          {n.actores.length > 0 && (
                            <p>{n.actores.map((a) => a.nombre).join(", ")}</p>
                          )}
                          {n.variosActores && (
                            <Aviso
                              titulo="Posible duplicado"
                              texto="Varios actores prevén compras para esta necesidad. Revisa si se repiten."
                            />
                          )}
                          {n.sobrecobertura && (
                            <Aviso
                              titulo="Sobrecobertura"
                              texto="La cantidad prevista supera la necesidad registrada."
                            />
                          )}
                        </li>
                      ))}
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

function cantidad(valor: string) {
  return valor.replace(/\.0+$/, "").replace(".", ",");
}
function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="mt-3">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-revision-tenue px-2 py-1 text-xs font-medium text-revision">
        <span className="size-1.5 rounded-full bg-current" />
        {titulo}
      </span>
      <p className="nota">{texto}</p>
    </div>
  );
}
