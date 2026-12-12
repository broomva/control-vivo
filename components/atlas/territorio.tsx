"use client";
import { useState } from "react";
import type { Detalle } from "@/lib/atlas/datos";
import { departamentos, ubicacion } from "@/lib/atlas/territorio";
import { formatearCop as cop, sumarCop } from "@/lib/formato";
import tvec from "@/public/datos/tvec-por-departamento.json";
import limites from "@/public/geo/colombia.json";

const capas = ["Compras TVEC", "Emergencia", "Proveedores", "Incidentes"];
const lugares = Object.entries(limites);
const fechas = tvec.datos.flatMap((d) => [d.desde, d.hasta]).sort();

export function Territorio({
  detalle,
  catalogo,
}: {
  detalle?: Detalle;
  catalogo: Record<string, string>;
}) {
  const [capa, cambiar] = useState(capas[0]);
  const [zona, seleccionar] = useState(
    tvec.datos[0]?.departamento ?? departamentos[0],
  );
  const [elegido, elegir] = useState("");
  const [item, filtrar] = useState("");
  const referencia = capa === capas[0];
  const incidentes = capa === capas[3];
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
  const filas = tvec.datos.filter((d) => !item || item === d.item);
  const totales = new Map(
    departamentos.map((d) => [
      d,
      filas
        .filter((f) => f.departamento === d)
        .reduce((s, f) => s + f.compras, 0),
    ]),
  );
  const max = Math.max(1, ...totales.values());
  const locales = filas.filter((f) => f.departamento === zona);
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
              disabled={!detalle && c !== capas[0]}
              onClick={() => cambiar(c)}
            >
              {c}
            </button>
          ))}
        </div>
        {referencia ? (
          <select
            aria-label="Artículo del catálogo"
            value={item}
            onChange={(e) => filtrar(e.target.value)}
          >
            <option value="">Todo el catálogo</option>
            {[...new Set(tvec.datos.map((d) => d.item))].map((i) => (
              <option key={i} value={i}>
                {catalogo[i] ?? i}
              </option>
            ))}
          </select>
        ) : (
          <span>Ubicaciones ilustrativas · Datos ficticios</span>
        )}
      </div>
      {!detalle && (
        <p className="nota">
          Ingresa a la Mesa para ver las capas de la emergencia.
        </p>
      )}
      <div className="escena">
        <div className="mapa trama">
          {referencia && (
            <div className="fuente-mapa">
              {tvec.muestra ? "Muestra ficticia" : "Datos abiertos"} · TVEC{" "}
              {tvec.dataset}
              <br />
              {fechas[0]} a {fechas.at(-1)}
            </div>
          )}
          <svg viewBox="-8 0 510 574" aria-label="Colombia por departamento">
            <text x="10" y="79" fontSize="12" fill="#b3c9dc">
              San Andrés
            </text>
            <text x="220" y="31" fontSize="14" fill="#94bbd8" letterSpacing="3">
              MAR CARIBE
            </text>
            <text x="12" y="265" fontSize="12" fill="#94bbd8">
              PACÍFICO
            </text>
            {lugares.map(([d, path]) => {
              const n = totales.get(d) ?? 0;
              const tono =
                referencia && n
                  ? `oklch(${42 + 40 * Math.sqrt(n / max)}% 0.13 240)`
                  : "#142d41";
              return (
                // biome-ignore lint/a11y/useSemanticElements: El mapa usa controles en coordenadas SVG.
                <path
                  key={d}
                  className={referencia && zona === d ? "seleccion" : ""}
                  d={path}
                  fill={tono}
                  role="button"
                  aria-label={d}
                  tabIndex={referencia ? 0 : -1}
                  onClick={() => {
                    seleccionar(d);
                    cambiar(capas[0]);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      seleccionar(d);
                    }
                  }}
                >
                  <title>
                    {d}
                    {referencia ? ` · ${n} compras` : ""}
                  </title>
                </path>
              );
            })}
            {!referencia &&
              puntos.map((m) => {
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
                      if (e.key === "Enter" || e.key === " ") elegir(m);
                    }}
                  >
                    <title>{m}</title>
                  </circle>
                );
              })}
          </svg>
        </div>
        <aside className="vidrio panel">
          {referencia ? (
            <div className="entrada">
              <div className="ceja">
                {tvec.muestra
                  ? "TVEC · Muestra ficticia"
                  : "TVEC · Datos abiertos"}
              </div>
              <h2>{zona}</h2>
              <p className="nota">
                {totales.get(zona)} compras · Más claro indica más compras. El
                azul oscuro indica ausencia de registros.
              </p>
              <select
                aria-label="Departamento"
                value={zona}
                onChange={(e) => seleccionar(e.target.value)}
              >
                {departamentos.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <ul className="lista">
                {locales.map((d) => (
                  <li key={d.item}>
                    <strong>{catalogo[d.item] ?? d.item}</strong>
                    <div className="fila">
                      <span>{d.compras} compras</span>
                      <span className="ok">{cop(d.medianaCop)} · mediana</span>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="nota">
                Mediana del precio unitario en COP.
                <br />
                TVEC · {tvec.dataset} · {fechas[0]} a {fechas.at(-1)}
              </p>
            </div>
          ) : (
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
                              {capa === capas[2]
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
                    {capa === capas[1] &&
                      necesidades
                        .filter((n) => n.municipio === municipio)
                        .map((n) => (
                          <li key={n.concepto + n.unidad}>
                            {n.concepto} · {n.cantidadCubierta} de{" "}
                            {n.cantidadNecesaria} {n.unidad} en compras
                            previstas ·{" "}
                            {n.actores.map((a) => a.nombre).join(", ")}
                          </li>
                        ))}
                  </ul>
                </>
              )}
              {capa === capas[2] && (
                <p className="nota">
                  Ubicación de las compras atendidas por cada proveedor.
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
