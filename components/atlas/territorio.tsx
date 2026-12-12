"use client";
import { useState } from "react";
import { enlacePublico, type Necesidad, type Sismo } from "@/lib/atlas/sismo";
import { fuenteSenal, puntoMunicipio } from "@/lib/atlas/territorio";
import {
  formatearCop as cop,
  formatearPorcentaje as porcentaje,
  proporcionBps,
} from "@/lib/formato";
import limites from "@/public/geo/colombia.json";
import { Registros } from "./registros";
import { Alcance, Comparar, Resultado } from "./simulacion";

const epicentro = puntoMunicipio("27660");
const zonas = Object.entries(limites);
export function Territorio({
  datos,
  senales,
}: {
  datos: Sismo;
  senales: boolean;
}) {
  const [control, comparar] = useState(false);
  const simulacion = control ? datos.reproduccion : undefined;
  const [divipola, elegir] = useState("");
  const [nit, seleccionar] = useState("");
  const [pais, ampliar] = useState(false);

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
  const decisiones = new Map(simulacion?.contratos.map((e) => [e.id, e]));
  const maximo = lista[0]?.valorCop ?? "0";
  const contexto = datos.necesidad?.municipios.find(
    (m) => m.codigo === lugar?.divipola,
  );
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
        {datos.reproduccion ? (
          <Comparar activo={control} cambiar={comparar} />
        ) : (
          <span>
            {senales
              ? "Para revisión humana · Registros públicos"
              : "Ubicación de las entidades contratantes"}
          </span>
        )}
        {senales ? (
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
          <span>
            {meta.totales.municipios} municipios · {meta.totales.entidades}{" "}
            entidades
          </span>
        )}
      </div>

      {simulacion && <Alcance motor={simulacion} />}
      <div className={senales ? "escena senales" : "escena"}>
        <div>
          <div className="trama mapa contratos">
            <div className="control-mapa vidrio">
              <button
                type="button"
                onClick={() => ampliar(!general)}
                disabled={!regional}
              >
                {general ? "Acercar" : "Ver Colombia"}
              </button>
            </div>
            <svg
              role="img"
              key={general ? "pais" : "region"}
              viewBox={general ? "-8 0 510 574" : "118 193 140 157"}
              aria-label="Municipios de las entidades contratantes"
            >
              {zonas.map(([d, path]) => (
                <path
                  key={d}
                  d={path}
                  fill="var(--tenue)"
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
                    aria-pressed={lugar === t}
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
                    fill={`color-mix(in oklab, var(--tinta) ${bps / 100}%, var(--tinta-tenue))`}
                    fillOpacity=".8"
                    style={{
                      stroke:
                        lugar === t ? "var(--tinta)" : "var(--superficie)",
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
                    d="M-8 0H8 M0 -8V8 M-6 0L-24 -15H-128"
                    fill="none"
                    style={{ stroke: "var(--tinta)", strokeWidth: 2 }}
                  />
                  <text
                    x="-130"
                    y="-51"
                    fontSize="12"
                    fill="var(--tinta)"
                    stroke="var(--superficie)"
                    strokeWidth="3"
                    paintOrder="stroke"
                  >
                    Epicentro · SGC
                  </text>
                  <text
                    x="-130"
                    y="-25"
                    fontSize="12"
                    fill="var(--tinta)"
                    stroke="var(--superficie)"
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
                    fill="var(--tinta)"
                    stroke="var(--superficie)"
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
            <div className="clave-mapa vidrio">
              Tamaño · Monto <span>Menor pago</span>
              <i />
              <span>Mayor pago</span>
            </div>
          </div>
          <p className="nota">
            <a
              href="https://www2.sgc.gov.co/Noticias/Paginas/SGC-actualiza-la-informacion-sobre-el-sismo-ocurrido-en-San-Jose-del-Palmar-Choco.aspx"
              target="_blank"
              rel="noreferrer"
              className="origen"
            >
              Epicentro según el Servicio Geológico Colombiano ↗
            </a>{" "}
            · El marcador indica la cabecera municipal. Municipio de la entidad
            contratante. El lugar de ejecución puede ser distinto. Límites de
            Natural Earth y cabeceras de DANE · DIVIPOLA.
          </p>
        </div>
        <aside className="panel lateral" key={nit}>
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
              {!senales && datos.necesidad && contexto && (
                <Contexto
                  lugar={contexto}
                  datos={datos.necesidad}
                  monto={lugar.valorCop}
                />
              )}
              {!centro && <p>Ubicación sin coordenadas en DIVIPOLA.</p>}
              {senales && (
                <>
                  <p className="nota">
                    El mapa conserva el total municipal. Las señales orientan la
                    revisión y no establecen responsabilidad.
                  </p>
                  <ul className="lista">
                    {empresas
                      .filter((p) => localesNit.has(p.nit))
                      .map((p) => (
                        <li key={p.nit}>
                          <strong>{p.nombre}</strong>
                          {simulacion &&
                            locales
                              .filter((c) => c.proveedor.id === p.nit)
                              .map((c) => {
                                const e = decisiones.get(c.id);
                                return (
                                  e && (
                                    <div key={c.id} className="nota">
                                      {c.id}
                                      <Resultado
                                        evaluacion={e}
                                        motor={simulacion}
                                      />
                                    </div>
                                  )
                                );
                              })}
                          {p.senales.map((s) => (
                            <div key={s.codigo}>
                              <p className="revision">{s.detalle}</p>
                              {fuenteSenal(s.codigo).map((id) => {
                                const f = meta.fuentes.find((f) => f.id === id);
                                const url = enlacePublico(
                                  f?.url ?? `https://www.datos.gov.co/d/${id}`,
                                );
                                if (!url)
                                  return (
                                    <span key={id}>{f?.nombre ?? id}</span>
                                  );
                                return (
                                  <a
                                    className="origen"
                                    key={id}
                                    target="_blank"
                                    rel="noreferrer"
                                    href={url}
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
                reproduccion={simulacion}
              />
            </>
          ) : (
            <p>Sin contratos para este filtro.</p>
          )}
        </aside>
      </div>
    </>
  );
}

function Contexto({
  lugar,
  datos,
  monto,
}: {
  lugar: Necesidad["municipios"][number];
  datos: Necesidad;
  monto: string;
}) {
  const poblacion = lugar.poblacion;
  const porPersona = poblacion
    ? cop(String((BigInt(monto) + BigInt(poblacion) / 2n) / BigInt(poblacion)))
    : "Sin dato";
  return (
    <section className="contexto">
      <div className="fila">
        <div>
          Contratado por persona<strong className="block">{porPersona}</strong>
        </div>
        <div>
          Pobreza multidimensional
          <strong className="block">
            {lugar.ipm === null
              ? "Sin dato"
              : `${lugar.ipm.toLocaleString("es-CO")} %`}
          </strong>
        </div>
      </div>
      <small>
        {datos.fuente.nombre} · vía {datos.fuente.via}. Contexto previo al
        sismo.
      </small>
      <details>
        <summary>Población y límites</summary>
        <p>Habitantes · {poblacion?.toLocaleString("es-CO") ?? "Sin dato"}</p>
        <p>Hogares · {lugar.hogares?.toLocaleString("es-CO") ?? "Sin dato"}</p>
        <p>
          Viviendas sin acueducto ·{" "}
          {lugar.viviendasSinAcueducto?.toLocaleString("es-CO") ?? "Sin dato"}
        </p>
        {datos.limites.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </details>
    </section>
  );
}
