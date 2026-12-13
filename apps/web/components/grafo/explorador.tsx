"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { formatearCop } from "@/lib/formato";
import {
  type Caso,
  type Nodo,
  rastreable,
  red,
  type Tipo,
  tipos,
} from "@/lib/grafo/modelo";
import { colores } from "./colores";
import { Icono } from "./icono";
import { Plano, Saldo } from "./plano";
import "./grafo.css";

function clave(t: string) {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function enlace(url: string, etiqueta: string) {
  return (
    <a href={url} rel="noopener noreferrer" target="_blank">
      {etiqueta} <Icono tipo="salir" />
    </a>
  );
}

export function Ficha({
  caso: c,
  n,
  corte,
  buscar,
}: {
  caso: Caso;
  n: Nodo;
  corte: string;
  buscar: (texto: string) => void;
}) {
  const { enlaces } = red(c);
  const senales = c.senales.filter((s) => s.tipo === n.tipo);
  const relacionado =
    ["entidad", "municipio", "rubro", "fuente", "proveedor"].includes(n.tipo) &&
    n.nombre !== "Sin nombre publicado";
  return (
    <>
      <div className="ga-sello" style={{ color: colores[n.tipo] }}>
        <Icono tipo={n.tipo} />
        {n.titulo}
      </div>
      <h3>{n.nombre}</h3>
      <Saldo nodo={n} enlaces={enlaces} />
      <ul className="ga-hechos">
        {n.hechos.map((texto, i) => (
          <li key={`${i}-${texto}`}>{texto}</li>
        ))}
      </ul>
      {senales.map(({ texto, url }, i) => (
        <div className="ga-senal" key={`${i}-${texto}`}>
          <b>Señal de revisión</b>
          <p>{texto}</p>
          {url && enlace(url, "Ver fuente de la señal")}
        </div>
      ))}
      <div className="ga-enlaces">
        {n.url &&
          enlace(
            n.url,
            n.tipo === "pago" ? "Ver plan de pagos" : "Ver conjunto de datos",
          )}
        {c.url && enlace(c.url, `Abrir expediente ${c.origen}`)}
        {c.origen === "Mesa" &&
          enlace("/mesa/espina", "Consultar la espina de la Mesa")}
        {c.origen !== "Mesa" && (c.url || n.url) && (
          <small className="ga-fuente">
            Fuente: {c.origen} · corte {corte}
          </small>
        )}
      </div>
      {relacionado && (
        <button
          type="button"
          className="ga-accion"
          onClick={() => buscar(n.nombre)}
        >
          <Icono tipo="buscar" />
          Explorar relaciones
        </button>
      )}
    </>
  );
}

function Buscador({
  casos,
  texto,
  seleccionar,
}: {
  casos: Caso[];
  texto: string;
  seleccionar: (c: Caso) => void;
}) {
  const [consulta, escribir] = useState(texto);
  const [conSenal, filtrar] = useState(false);
  const [pagados, filtrarPagados] = useState(false);
  const [entregas, filtrarEntregas] = useState(false);
  const [limite, ampliar] = useState(25);
  const coincidencias = useMemo(() => {
    const q = clave(consulta);
    return casos.filter(
      (c) =>
        (!conSenal || c.senales.length > 0) &&
        (!pagados || rastreable(c)) &&
        (!entregas || c.entregas.length > 0) &&
        (!q ||
          clave(
            [
              c.id,
              c.entidad,
              c.proveedor,
              c.municipio,
              c.departamento,
              c.rubro,
              ...c.fuentes.map((f) => f.nombre),
            ].join(" "),
          ).includes(q)),
    );
  }, [casos, consulta, conSenal, pagados, entregas]);
  return (
    <>
      <h3>Explorar relaciones</h3>
      <label className="ga-busqueda">
        <Icono tipo="buscar" />
        <input
          type="search"
          aria-label="Buscar en el grafo"
          placeholder="Entidad, proveedor, municipio o contrato"
          value={consulta}
          onChange={(e) => {
            escribir(e.target.value);
            ampliar(25);
          }}
        />
      </label>
      <div className="ga-opciones">
        <button
          type="button"
          aria-pressed={conSenal}
          onClick={() => filtrar(!conSenal)}
        >
          Con señales
        </button>
        <button
          type="button"
          aria-pressed={pagados}
          onClick={() => filtrarPagados(!pagados)}
        >
          Con ruta de pago
        </button>
        <button
          type="button"
          aria-pressed={entregas}
          onClick={() => filtrarEntregas(!entregas)}
        >
          {casos[0]?.origen === "Mesa" ? "Con recibido" : "Con ejecución"}
        </button>
      </div>
      <p aria-live="polite">
        {coincidencias.length}{" "}
        {coincidencias.length === 1 ? "resultado" : "resultados"}
      </p>
      <div className="ga-resultados">
        {coincidencias.slice(0, limite).map((c) => (
          <button type="button" key={c.id} onClick={() => seleccionar(c)}>
            <span>
              {c.origen === "Mesa" ? c.concepto : c.id} · {c.municipio}
            </span>
            <b>{c.proveedor || "Sin nombre publicado"}</b>
            <span>
              {c.entidad} · {formatearCop(c.valor)}
            </span>
          </button>
        ))}
      </div>
      {coincidencias.length > limite && (
        <button
          type="button"
          className="ga-accion"
          onClick={() => ampliar(limite + 25)}
        >
          Ver más resultados
        </button>
      )}
    </>
  );
}

export function Explorador({
  inicial,
  posicion,
  cantidad,
  cargarPublicos,
  mesa,
  corte,
}: {
  inicial: Caso;
  posicion: number;
  cantidad: number;
  cargarPublicos: () => Promise<Caso[]>;
  mesa: Caso[];
  corte: string;
}) {
  const [local, origen] = useState(false);
  const [catalogo, guardar] = useState<Caso[]>();
  const casos = local ? mesa : catalogo;
  const [cargando, iniciar] = useTransition();
  const [error, fallo] = useState(false);
  const [elegido, elegir] = useState(inicial?.id);
  const [seguir, trazar] = useState(false);
  const [filtro, filtrar] = useState<Tipo>();
  const [lista, listar] = useState(false);
  const [consulta, escribir] = useState("");
  const [nodo, detallar] = useState<string>();
  const panel = useRef<HTMLDialogElement>(null);
  const indice = casos
    ? Math.max(
        0,
        casos.findIndex((c) => c.id === elegido),
      )
    : posicion;
  const total = casos?.length ?? cantidad;
  const c = casos ? casos[indice] : inicial;
  function explorar(accion: (datos: Caso[]) => void) {
    if (casos) return accion(casos);
    if (cargando) return;
    fallo(false);
    iniciar(async () => {
      try {
        const datos = await cargarPublicos();
        guardar(datos);
        accion(datos);
      } catch {
        fallo(true);
      }
    });
  }
  function cambiar(caso: Caso) {
    elegir(caso.id);
    filtrar(undefined);
    trazar(false);
    panel.current?.close();
  }
  function buscar(texto: string) {
    explorar(() => {
      escribir(texto);
      listar(true);
      if (!panel.current?.open) panel.current?.showModal();
      panel.current?.scrollTo(0, 0);
    });
  }
  if (!c)
    return (
      <p>
        Sin registros disponibles.{" "}
        {local && (
          <button type="button" onClick={() => origen(false)}>
            Ver SECOP
          </button>
        )}
      </p>
    );
  const { nodos, enlaces } = red(c);
  const visible = nodos.find((n) => n.id === nodo);
  const grupos = Object.keys(tipos) as Tipo[];
  const nombre = (tipo: Tipo) =>
    nodos.find((n) => n.tipo === tipo)?.titulo ?? tipos[tipo];
  return (
    <section
      className="ga"
      id="grafo-actores"
      aria-label="Grafo de actores y movimientos"
    >
      <div className="ga-barra">
        <div className="ga-total">
          <span>
            {local ? (
              "Asignado en la Mesa"
            ) : (
              <>
                Valor contratado · {c.origen} ·{" "}
                <time dateTime={corte} className="font-mono">
                  {corte}
                </time>
              </>
            )}
          </span>
          <strong className="cifra" title={formatearCop(c.valor)}>
            {formatearCop(c.valor)}
          </strong>
        </div>
        <div className="ga-herramientas">
          {mesa.length > 0 && (
            <button
              type="button"
              className="ga-accion"
              onClick={() => {
                origen(!local);
                cambiar(local ? inicial : mesa[0]);
              }}
            >
              {local ? "Ver SECOP" : "Ver mi fondo"}
            </button>
          )}
          <button
            type="button"
            className="ga-accion"
            onClick={() => buscar("")}
          >
            <Icono tipo="buscar" />
            {local ? "Buscar asignación" : "Buscar contrato"}
          </button>
          <button
            type="button"
            className="ga-accion ga-principal"
            aria-pressed={seguir}
            disabled={!rastreable(c)}
            onClick={() => {
              filtrar(undefined);
              trazar(!seguir);
            }}
          >
            <Icono tipo="ruta" />
            {seguir ? "Ver toda la red" : "Seguir el dinero"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="ga-estado">
          No se pudo cargar el corte. Vuelve a intentar la consulta.
        </p>
      )}
      {cargando && <output className="ga-estado">Cargando contratos…</output>}
      <fieldset className="ga-filtros" aria-label="Filtrar por tipo de nodo">
        <button
          type="button"
          aria-pressed={!filtro && !seguir}
          onClick={() => {
            filtrar(undefined);
            trazar(false);
          }}
        >
          Todos
        </button>
        {grupos
          .filter((t) => nodos.some((n) => n.tipo === t))
          .map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={filtro === t}
              onClick={() => {
                filtrar(filtro === t ? undefined : t);
                trazar(false);
              }}
            >
              <i
                style={{
                  backgroundColor: `var(--ga-filtro-${t}, ${colores[t]})`,
                }}
                aria-hidden="true"
              />
              {nombre(t)}
            </button>
          ))}
      </fieldset>
      <div className="ga-campo" data-fuentes={c.fuentes.length}>
        <div className="ga-pasos">
          <button
            type="button"
            aria-label="Registro anterior"
            disabled={!indice || cargando}
            onClick={() => explorar((datos) => cambiar(datos[indice - 1]))}
          >
            <Icono tipo="anterior" />
          </button>
          <span>
            {indice + 1} de {total}
          </span>
          <button
            type="button"
            aria-label="Registro siguiente"
            disabled={indice + 1 >= total || cargando}
            onClick={() => explorar((datos) => cambiar(datos[indice + 1]))}
          >
            <Icono tipo="siguiente" />
          </button>
        </div>
        {c.fuentes.length < 3 && (
          <div className="ga-objeto">
            <strong>
              {local ? "Concepto de la asignación" : "Detalle del contrato"}
            </strong>
            <p>{c.concepto}</p>
          </div>
        )}
        <Plano
          key={c.id}
          caso={c}
          seguir={seguir}
          filtro={filtro}
          abrir={(n) => {
            listar(false);
            detallar(n.id);
            panel.current?.showModal();
          }}
        />
      </div>
      <div className="ga-notas">
        <span>
          {!c.fuentes.length
            ? "Sin fuentes desagregadas. "
            : c.pagado === null
              ? "Sin información de pago. "
              : c.pagado === "0"
                ? "Sin pago positivo registrado. "
                : ""}
          {!c.rubro && !local ? "Sin rubro identificable. " : ""}Cada importe
          corresponde a una etapa. Los importes no se suman.
        </span>
        <details>
          <summary>Ver relaciones en texto</summary>
          <ul>
            {enlaces.map((e) => (
              <li key={e.de + e.a}>
                {nodos.find((n) => n.id === e.de)?.nombre} → {e.accion} →{" "}
                {nodos.find((n) => n.id === e.a)?.nombre}{" "}
                {e.valor !== null && formatearCop(e.valor)}
              </li>
            ))}
          </ul>
        </details>
      </div>
      <dialog
        ref={panel}
        className="ga-panel"
        aria-label={lista ? "Explorar relaciones" : visible?.titulo}
        onClose={() => {
          listar(false);
          detallar(undefined);
        }}
      >
        <button
          type="button"
          className="ga-cerrar"
          aria-label="Cerrar panel"
          onClick={() => panel.current?.close()}
        >
          <Icono tipo="cerrar" />
        </button>
        {error && (
          <p role="alert">No se pudo cargar el corte. Inténtalo de nuevo.</p>
        )}
        {lista && casos ? (
          <Buscador casos={casos} texto={consulta} seleccionar={cambiar} />
        ) : (
          visible && (
            <Ficha caso={c} n={visible} corte={corte} buscar={buscar} />
          )
        )}
      </dialog>
    </section>
  );
}
