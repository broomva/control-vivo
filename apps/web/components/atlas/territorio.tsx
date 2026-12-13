"use client";
import { useEffect, useMemo, useState } from "react";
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
  formatearPorcentaje as porcentaje,
} from "@/lib/formato";
import { Mapa } from "./mapa";
import { Registros } from "./registros";
import { Alcance, Comparar, Resultado } from "./simulacion";

export function Territorio({
  datos,
  senales,
  municipio,
}: {
  datos: Sismo;
  senales: boolean;
  municipio?: string;
}) {
  const [control, comparar] = useState(false);
  const simulacion = control ? datos.reproduccion : undefined;
  const [divipola, elegir] = useState(municipio);
  const [nit, seleccionar] = useState("");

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
  const seleccionado = lista.find((t) => t.divipola === divipola);
  const lugar = seleccionado ?? lista[0];
  const codigo = seleccionado?.divipola;
  useEffect(() => {
    const url = new URL(location.href);
    if (codigo && !nit) url.searchParams.set("municipio", codigo);
    else url.searchParams.delete("municipio");
    if (url.href !== location.href) history.replaceState(null, "", url);
  }, [codigo, nit]);
  const locales = publicos.filter(
    (c) => c.entidad.divipola === lugar?.divipola,
  );
  const localesNit = new Set(
    locales
      .filter((c) => c.proveedor.tipo === "juridica")
      .map((c) => c.proveedor.id),
  );
  const empresasLocales = empresas.filter((p) => localesNit.has(p.nit));

  const contexto = datos.necesidad?.municipios.find(
    (m) => m.codigo === lugar?.divipola,
  );
  return (
    <>
      {divipola !== undefined && !seleccionado && (
        <p aria-live="polite" className="aviso">
          Municipio no encontrado en esta vista.
          {lugar && ` Se muestra ${lugar.municipio} · ${lugar.departamento}.`}
        </p>
      )}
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
              elegir(undefined);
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
        ) : seleccionado ? (
          <a
            className="origen inline-flex min-h-11 items-center"
            href="#contratos"
          >
            Ver contratos de {seleccionado.municipio} ↓
          </a>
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
          <Mapa lista={lista} seleccion={lugar?.divipola} elegir={elegir} />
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
            contratante. El lugar de ejecución puede ser distinto. Globo y
            límites de Natural Earth y cabeceras de DANE · DIVIPOLA.
          </p>
        </div>
        <aside id="contratos" className="panel lateral" key={nit}>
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
              {!puntoMunicipio(lugar.divipola) && (
                <p>Ubicación sin coordenadas en DIVIPOLA.</p>
              )}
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
