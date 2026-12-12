"use client";
import { type ReactNode, useState } from "react";
import type { Sismo } from "@/lib/atlas/sismo";
import { fuenteSenal, puntoMunicipio } from "@/lib/atlas/territorio";
import {
  formatearCop as cop,
  formatearPorcentaje as porcentaje,
  proporcionBps,
} from "@/lib/formato";
import limites from "@/public/geo/colombia.json";
import { Registros } from "./registros";

const epicentro = puntoMunicipio("27660");
const zonas = Object.entries(limites);
export function Territorio({
  datos,
  real,
  children,
}: {
  datos: Sismo;
  real: boolean;
  children?: ReactNode;
}) {
  const [divipola, elegir] = useState("");
  const [senales, filtrar] = useState(false);
  const [nit, seleccionar] = useState("");
  const [pais, ampliar] = useState(false);
  const [demo, mostrar] = useState(false);
  const { meta, territorio, proveedores, contratos } = datos;
  const empresas = proveedores
    .filter((p) => p.senales.length)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const indice = new Set(empresas.map((p) => p.nit));
  const publicos = contratos.filter(
    (c) =>
      !senales ||
      (c.proveedor.tipo === "juridica" &&
        indice.has(c.proveedor.id) &&
        (!nit || nit === c.proveedor.id)),
  );
  const ciudades = new Set(publicos.map((c) => c.entidad.divipola));
  const lista = territorio
    .filter((t) => ciudades.has(t.divipola))
    .sort((a, b) => (BigInt(b.valorCop) > BigInt(a.valorCop) ? 1 : -1));
  const lugar = lista.find((t) => t.divipola === divipola) ?? lista[0];
  const locales = publicos.filter(
    (c) => c.entidad.divipola === lugar?.divipola,
  );
  const localesNit = new Set(locales.map((c) => c.proveedor.id));
  const maximo = lista[0]?.valorCop ?? "0";
  const centro = lugar && puntoMunicipio(lugar.divipola);
  const regional =
    centro &&
    centro.x > 125 &&
    centro.x < 249 &&
    centro.y > 200 &&
    centro.y < 340;
  const general = pais || !regional;
  const escala = general ? 1 : 0.29;
  const radio = (valor: string) =>
    escala * (3 + 18 * Math.sqrt(proporcionBps(valor, maximo) / 10000));

  return (
    <>
      <div className="herramientas">
        <div className="capas">
          <button
            type="button"
            aria-pressed={!senales && !demo}
            onClick={() => {
              mostrar(false);
              filtrar(false);
              seleccionar("");
            }}
          >
            Contratos por municipio
          </button>
          <button
            type="button"
            aria-pressed={senales && !demo}
            onClick={() => {
              mostrar(false);
              filtrar(true);
            }}
          >
            Señales de proveedores
          </button>
          {children && (
            <button
              type="button"
              aria-pressed={demo}
              onClick={() => mostrar(!demo)}
            >
              Plataforma · Demo
            </button>
          )}
        </div>
        {!demo && senales ? (
          <select
            value={nit}
            aria-label="Proveedor con señales"
            onChange={(e) => {
              seleccionar(e.target.value);
              elegir("");
            }}
          >
            <option value="">Todos con señales ({empresas.length})</option>
            {empresas.map((p) => (
              <option key={p.nit} value={p.nit}>
                {p.nombre}
              </option>
            ))}
          </select>
        ) : (
          !demo && (
            <span>
              {meta.totales.municipios} municipios · {meta.totales.entidades}{" "}
              entidades
            </span>
          )
        )}
      </div>
      {demo ? (
        children
      ) : (
        <div className="escena">
          <div>
            <div className="trama mapa contratos">
              <div className="control-mapa">
                <button
                  type="button"
                  onClick={() => ampliar(!general)}
                  disabled={!regional}
                >
                  {general ? "Acercar" : "Ver Colombia"}
                </button>
              </div>
              <svg
                viewBox={general ? "-8 0 510 574" : "118 193 140 157"}
                aria-label="Municipios de las entidades contratantes"
              >
                {zonas.map(([d, path]) => (
                  <path
                    key={d}
                    d={path}
                    fill="#153655"
                    style={{ strokeWidth: 0.6 * escala }}
                  />
                ))}
                {lista.map((t) => {
                  const p = puntoMunicipio(t.divipola);
                  if (!p) return null;
                  const bps = proporcionBps(t.pagadoCop, t.valorCop);
                  return (
                    // biome-ignore lint/a11y/useSemanticElements: Controles sobre el mapa vectorial, duplicados en el selector de municipios.
                    <circle
                      role="button"
                      key={t.divipola}
                      tabIndex={0}
                      aria-label={`${t.municipio} · ${cop(t.valorCop)}`}
                      onClick={() => elegir(t.divipola)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          elegir(t.divipola);
                        }
                      }}
                      cx={p.x}
                      cy={p.y}
                      r={radio(t.valorCop)}
                      fill={`oklch(${62 + bps / 500}% .14 ${250 - bps / 125})`}
                      fillOpacity=".8"
                      style={{
                        stroke: lugar === t ? "white" : "#b8def7",
                        strokeWidth: (lugar === t ? 2.4 : 0.6) * escala,
                      }}
                    >
                      <title>{`${t.municipio} · ${cop(t.valorCop)} · ${porcentaje(bps)} pagado`}</title>
                    </circle>
                  );
                })}
                {epicentro && (
                  <g
                    pointerEvents="none"
                    transform={`translate(${epicentro.x} ${epicentro.y}) scale(${escala})`}
                  >
                    <path
                      d="M-8 0H8 M0 -8V8 M-6 0L-102 -42H-127"
                      fill="none"
                      style={{ stroke: "#ffe592", strokeWidth: 2 }}
                    />
                    <text
                      x="-130"
                      y="-51"
                      fontSize="12"
                      fill="#ffe592"
                      stroke="#102538"
                      strokeWidth="3"
                      paintOrder="stroke"
                    >
                      Epicentro
                    </text>
                    <text
                      x="-130"
                      y="-25"
                      fontSize="12"
                      fill="white"
                      stroke="#102538"
                      strokeWidth="3"
                      paintOrder="stroke"
                    >
                      San José del Palmar
                    </text>
                  </g>
                )}
                {centro && lugar && (
                  <g
                    transform={`translate(${centro.x} ${centro.y}) scale(${escala})`}
                    pointerEvents="none"
                  >
                    <text
                      x="0"
                      y={radio(lugar.valorCop) / escala + 16}
                      fill="white"
                      stroke="#071828"
                      strokeWidth="4"
                      paintOrder="stroke"
                      textAnchor="middle"
                      fontSize="14"
                    >
                      {lugar.municipio}
                    </text>
                  </g>
                )}
              </svg>
              <div className="clave-mapa">
                Tamaño · Valor contratado <span>Menor pago</span>
                <i />
                <span>Mayor pago</span>
              </div>
            </div>
            <p className="nota">
              Municipio de la entidad contratante. El lugar de ejecución puede
              ser distinto. Límites de Natural Earth y cabeceras de DANE ·
              DIVIPOLA.
            </p>
          </div>
          <aside className="panel vidrio lateral">
            {lugar ? (
              <>
                <select
                  aria-label="Municipio"
                  value={lugar.divipola}
                  onChange={(e) => elegir(e.target.value)}
                >
                  {lista.map((t) => (
                    <option value={t.divipola} key={t.divipola}>
                      {t.municipio} · {t.departamento}
                    </option>
                  ))}
                </select>
                <div className="ceja">{lugar.departamento}</div>
                <h2>{lugar.municipio}</h2>
                <p>{cop(lugar.valorCop)} contratados</p>
                <p className="ok">
                  {cop(lugar.pagadoCop)} pagados ·{" "}
                  {porcentaje(proporcionBps(lugar.pagadoCop, lugar.valorCop))}
                </p>
                {!centro && <p>Ubicación sin coordenadas en DIVIPOLA.</p>}
                {senales && (
                  <>
                    <p className="nota">
                      El mapa conserva el total municipal. Las señales orientan
                      la revisión y no establecen responsabilidad.
                    </p>
                    <ul className="lista">
                      {empresas
                        .filter((p) => localesNit.has(p.nit))
                        .map((p) => (
                          <li key={p.nit}>
                            <strong>{p.nombre}</strong>
                            {p.senales.map((s) => (
                              <div key={s.codigo}>
                                <p className="revision">{s.detalle}</p>
                                {fuenteSenal(s.codigo).map((id) => {
                                  const f = meta.fuentes.find(
                                    (f) => f.id === id,
                                  );
                                  return (
                                    <a
                                      className="origen"
                                      key={id}
                                      target="_blank"
                                      rel="noreferrer"
                                      href={
                                        f?.url ??
                                        `https://www.datos.gov.co/d/${id}`
                                      }
                                    >
                                      {f?.nombre ?? id} ↗{" "}
                                    </a>
                                  );
                                })}
                              </div>
                            ))}
                          </li>
                        ))}
                    </ul>
                  </>
                )}
                <Registros
                  key={lugar.divipola + nit}
                  filas={locales}
                  real={real}
                />
              </>
            ) : (
              <p>Sin contratos para este filtro.</p>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
