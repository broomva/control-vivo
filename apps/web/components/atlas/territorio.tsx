"use client";
import { useMemo, useState } from "react";
import { cobertura, pagosInformados, textoCobertura } from "@/lib/atlas/fondos";
import { textoPublico } from "@/lib/atlas/reproduccion";
import {
  type Empresa,
  enlacePublico,
  type Fuente,
  type Necesidad,
  type Reproduccion,
  type Sismo,
} from "@/lib/atlas/sismo";
import { fuenteSenal, puntoMunicipio } from "@/lib/atlas/territorio";
import {
  formatearCop as cop,
  limitarBps,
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
  const porMunicipio = useMemo(() => {
    const grupos = Map.groupBy(contratos, (c) => c.entidad.divipola);
    return territorio.map((t) => ({
      ...t,
      pagos: pagosInformados(grupos.get(t.divipola) ?? []),
      alcance: cobertura(grupos.get(t.divipola) ?? [], t),
    }));
  }, [contratos, territorio]);
  const empresas = proveedores
    .filter((p) => p.senales.length || p.notaRegistro)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const conSenal = empresas.filter((p) => p.senales.length);
  const soloNota = empresas.filter((p) => !p.senales.length);
  const publicos = senales
    ? contratosDeProveedores(contratos, conSenal, nit)
    : contratos;
  const ciudades = new Set(publicos.map((c) => c.entidad.divipola));
  const lista = porMunicipio
    .filter((t) => ciudades.has(t.divipola))
    .sort((a, b) => (BigInt(b.valorCop) > BigInt(a.valorCop) ? 1 : -1));
  const lugar = lista.find((t) => t.divipola === divipola) ?? lista[0];
  const locales = publicos.filter(
    (c) => c.entidad.divipola === lugar?.divipola,
  );
  const localesNit = new Set(
    locales
      .filter((c) => c.proveedor.tipo === "juridica")
      .map((c) => c.proveedor.id),
  );
  const empresasLocales = empresas.filter((p) => localesNit.has(p.nit));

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
            aria-label="Proveedor"
            onChange={(e) => {
              seleccionar(e.target.value);
              elegir("");
            }}
          >
            <option value="">
              {soloNota.length
                ? `Proveedores (${conSenal.length} con señales)`
                : `Todos con señales (${conSenal.length})`}
            </option>
            {conSenal.map((p) => (
              <option key={p.nit} value={p.nit}>
                {p.nombre}
              </option>
            ))}
            {soloNota.length > 0 && (
              <optgroup label="Notas de registro sin señales">
                {soloNota.map((p) => (
                  <option key={p.nit} value={p.nit}>
                    {p.nombre}
                  </option>
                ))}
              </optgroup>
            )}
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
            {/* biome-ignore lint/a11y/useSemanticElements: Los botones del mapa requieren un grupo SVG, no un fieldset HTML. */}
            <svg
              role="group"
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
                const bps = t.pagos.avance;
                const descripcion = [
                  t.municipio,
                  cop(t.valorCop),
                  bps === null
                    ? "Avance del pago · Sin información"
                    : `${porcentaje(bps)} pagado`,
                  t.alcance && textoCobertura(t.alcance.pagos, t.alcance.total),
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  // biome-ignore lint/a11y/useSemanticElements: Controles sobre el mapa vectorial, duplicados en el selector de municipios.
                  <circle
                    role="button"
                    aria-pressed={lugar === t}
                    key={t.divipola}
                    tabIndex={0}
                    aria-label={descripcion}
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
                    fill={
                      bps === null
                        ? "var(--superficie)"
                        : `color-mix(in oklab, var(--tinta) ${limitarBps(bps) / 100}%, var(--tinta-tenue))`
                    }
                    fillOpacity=".8"
                    style={{
                      stroke:
                        lugar === t || bps === null
                          ? "var(--tinta)"
                          : "var(--superficie)",
                      strokeWidth: (lugar === t ? 2.4 : 0.6) * escala,
                    }}
                  >
                    <title>{descripcion}</title>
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
              {lista.some((t) => t.pagos.avance === null && t.alcance) && (
                <span>○ Sin información</span>
              )}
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
              {lugar.pagos.pagado === null ? (
                <p>Pago · Sin información</p>
              ) : (
                <p className="ok">
                  {cop(lugar.pagos.pagado)} pagados
                  {lugar.pagos.avance === null
                    ? " · Avance sin información"
                    : ` · ${porcentaje(lugar.pagos.avance)}`}
                </p>
              )}
              {lugar.alcance && (
                <p className="nota">
                  {textoCobertura(lugar.alcance.pagos, lugar.alcance.total)}.
                </p>
              )}
              {!senales && datos.necesidad && contexto && (
                <Contexto
                  lugar={contexto}
                  datos={datos.necesidad}
                  fuentes={meta.fuentes}
                  monto={lugar.valorCop}
                />
              )}
              {!centro && <p>Ubicación sin coordenadas en DIVIPOLA.</p>}
              {empresasLocales
                .filter(
                  (p) => p.notaRegistro && (!senales || !p.senales.length),
                )
                .map((p) => (
                  <div key={p.nit} className="mt-3">
                    <NombreProveedor empresa={p} fuentes={meta.fuentes} />
                  </div>
                ))}
              {senales && (
                <ListaSenales
                  empresasLocales={empresasLocales}
                  locales={locales}
                  simulacion={simulacion}
                  fuentes={meta.fuentes}
                />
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
  fuentes,
  lugar,
  datos,
  monto,
}: {
  lugar: Necesidad["municipios"][number];
  datos: Necesidad;
  fuentes: Fuente[];
  monto: string;
}) {
  const censo = /\bcenso\b[^0-9]*([12]\d{3})\b/i.exec(datos.fuente.nombre)?.[1];
  const poblacion = lugar.poblacion;
  const porPersona = poblacion
    ? cop(String((BigInt(monto) + BigInt(poblacion) / 2n) / BigInt(poblacion)))
    : "Sin dato";
  return (
    <section className="contexto">
      <div className="fila">
        <div>
          Contratado por habitante{censo && ` (censo ${censo})`}
          <strong className="block">{porPersona}</strong>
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
        {textoPublico(datos.fuente.nombre, fuentes)}. Contexto previo al sismo.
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
          <p key={l}>{textoPublico(l, fuentes)}</p>
        ))}
      </details>
    </section>
  );
}

function FuentesSenal({
  senal,
  fuentes,
}: {
  senal: Empresa["senales"][number];
  fuentes: Fuente[];
}) {
  const fuente = fuentes.find((f) => f.id === senal.fuente);
  const ids = fuente ? [fuente.id] : fuenteSenal(senal.codigo);
  return ids.map((id, i) => {
    const f = fuentes.find((f) => f.id === id);
    const url = enlacePublico(f?.url ?? `https://www.datos.gov.co/d/${id}`);
    const nombre = f?.nombre ?? id;
    const prefijoFecha =
      senal.tipoFechaFuente === "registro"
        ? "registro actualizado el"
        : "corte del";
    const etiqueta =
      i === 0 && senal.fechaFuente
        ? `${nombre}, ${prefijoFecha} ${senal.fechaFuente}`
        : nombre;
    if (!url) return <span key={id}>{etiqueta}</span>;
    return (
      <a
        className="origen"
        key={id}
        target="_blank"
        rel="noreferrer"
        href={url}
      >
        {etiqueta} ↗{" "}
      </a>
    );
  });
}

export function contratosDeProveedores(
  contratos: Sismo["contratos"],
  conSenal: Empresa[],
  nit: string,
) {
  // Al elegir una ficha con solo nota, sus contratos sustituyen al conjunto con señales.
  const elegidos = new Set(nit ? [nit] : conSenal.map((p) => p.nit));
  return contratos.filter(
    (c) => c.proveedor.tipo === "juridica" && elegidos.has(c.proveedor.id),
  );
}

function NombreProveedor({
  empresa,
  fuentes,
}: {
  empresa: Empresa;
  fuentes: Fuente[];
}) {
  return (
    <>
      <strong>{empresa.nombre}</strong>
      {empresa.notaRegistro && (
        <p className="nota">{textoPublico(empresa.notaRegistro, fuentes)}</p>
      )}
    </>
  );
}

export function ListaSenales({
  empresasLocales,
  locales,
  simulacion,
  fuentes,
}: {
  empresasLocales: Empresa[];
  locales: Sismo["contratos"];
  simulacion?: Reproduccion;
  fuentes: Fuente[];
}) {
  const conSenal = empresasLocales.filter((p) => p.senales.length);
  if (!conSenal.length) return null;
  const decisiones = new Map(simulacion?.contratos.map((e) => [e.id, e]));
  return (
    <>
      <p className="nota">
        El mapa conserva el total municipal. Las señales orientan la revisión y
        no establecen responsabilidad.
      </p>
      <ul className="lista">
        {conSenal.map((p) => (
          <li key={p.nit}>
            <NombreProveedor empresa={p} fuentes={fuentes} />
            {simulacion &&
              locales
                .filter((c) => c.proveedor.id === p.nit)
                .map((c) => {
                  const e = decisiones.get(c.id);
                  return (
                    e && (
                      <div key={c.id} className="nota">
                        {c.id}
                        <Resultado evaluacion={e} motor={simulacion} />
                      </div>
                    )
                  );
                })}
            {p.senales.map((s) => (
              <div key={s.codigo}>
                <p className="revision">{textoPublico(s.detalle, fuentes)}</p>
                <FuentesSenal senal={s} fuentes={fuentes} />
              </div>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}
