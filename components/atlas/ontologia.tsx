"use client";
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from "d3-force";
import { useMemo, useState } from "react";
import type { Detalle } from "@/lib/atlas/datos";
import {
  type Contrato,
  type Grafo,
  grafoInstancias,
  grafoTipos,
} from "@/lib/atlas/grafo";

function distribuir(grafo: Grafo) {
  const nodos = grafo.nodos.map((n, i) => ({
    ...n,
    x: 340 + Math.cos(i * 2.4) * 160,
    y: 260 + Math.sin(i * 2.4) * 160,
  }));
  type Punto = (typeof nodos)[number] & SimulationNodeDatum;
  const enlaces = grafo.aristas.map((a) => ({
    source: a.origen,
    target: a.destino,
  }));
  const motor = forceSimulation<Punto>(nodos)
    .stop()
    .force(
      "enlaces",
      forceLink<Punto, (typeof enlaces)[number]>(enlaces)
        .id((n) => n.id)
        .distance(155),
    )
    .force("carga", forceManyBody().strength(-500))
    .force("choques", forceCollide(74))
    .force("x", forceX(340).strength(0.06))
    .force("y", forceY(260).strength(0.11));
  motor.tick(200);
  function proyectar(eje: "x" | "y", margen: number, largo: number) {
    const valores = nodos.map((n) => n[eje]);
    const min = Math.min(...valores),
      max = Math.max(...valores);
    return (v: number) =>
      max === min
        ? largo / 2
        : margen + ((v - min) / (max - min)) * (largo - 2 * margen);
  }
  const x = proyectar("x", 82, 680),
    y = proyectar("y", 58, 520);
  return new Map(nodos.map((n) => [n.id, { ...n, x: x(n.x), y: y(n.y) }]));
}

function Red({
  grafo,
  seleccion,
  activar,
  elegirAccion,
}: {
  grafo: Grafo;
  seleccion: string;
  activar: (id: string) => void;
  elegirAccion: (id: string) => void;
}) {
  const puntos = useMemo(() => distribuir(grafo), [grafo]);
  const marcados = grafo.aristas.filter((a) => a.id === seleccion);
  return (
    <div className="red trama">
      <svg
        preserveAspectRatio="none"
        viewBox="0 0 680 520"
        aria-label="Relaciones entre objetos"
      >
        {grafo.aristas.map((a, i) => {
          const p = puntos.get(a.origen),
            q = puntos.get(a.destino);
          if (!p || !q) return null;
          const repetidas = grafo.aristas
            .slice(0, i)
            .filter(
              (e) => e.origen === a.origen && e.destino === a.destino,
            ).length;
          const altura = (repetidas % 2 ? -1 : 1) * (1 + repetidas) * 22;
          const distancia = Math.hypot(p.x - q.x, p.y - q.y) || 1;
          const mx = (p.x + q.x) / 2 + (altura * (q.y - p.y)) / distancia;
          const my = (p.y + q.y) / 2 + (altura * (p.x - q.x)) / distancia;
          const activa =
            a.id === seleccion ||
            a.origen === seleccion ||
            a.destino === seleccion;
          const interactiva = a.id.includes(".");
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: Solo las aristas de acción tienen rol de botón y admiten activación.
            <path
              role={interactiva ? "button" : undefined}
              tabIndex={interactiva ? 0 : undefined}
              onClick={() => {
                if (interactiva) elegirAccion(a.id);
              }}
              onKeyDown={(e) => {
                if (interactiva && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  elegirAccion(a.id);
                }
              }}
              key={a.id + a.origen}
              d={`M${p.x} ${p.y} Q${mx} ${my} ${q.x} ${q.y}`}
              stroke={activa ? "var(--tinta)" : "var(--croma-border-strong)"}
              fill="none"
              strokeWidth={activa ? 4 : 1.7}
            >
              <title>
                {a.id.includes(".") ? a.id : `${p.nombre} → ${q.nombre}`}
              </title>
            </path>
          );
        })}
      </svg>
      {Array.from(puntos.values(), (p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={
            seleccion === p.id ||
            marcados.some((a) => a.origen === p.id || a.destino === p.id)
          }
          className={p.alerta ? "alarma" : ""}
          onClick={() => activar(p.id)}
          title={p.detalle}
          style={{
            left: `${(100 * p.x) / 680}%`,
            top: `${(100 * p.y) / 520}%`,
          }}
        >
          <i />
          {p.nombre}
        </button>
      ))}
    </div>
  );
}

export function Ontologia({
  acciones,
  detalle,
  pagos,
}: {
  acciones: Contrato[];
  detalle?: Detalle;
  pagos: { pagoId: string; facturaId: string; montoCop: string }[];
}) {
  const [vivo, modo] = useState(false);
  const [rol, filtrar] = useState("");
  const [id, elegir] = useState("");
  const [objeto, enfocar] = useState("");
  const [compra, cambiar] = useState("");
  const disponibles = useMemo(
    () => acciones.filter((a) => !rol || a.roles.some((r) => r === rol)),
    [acciones, rol],
  );
  const accion =
    disponibles.find((a) => a.id === id) ??
    disponibles.find((a) => a.destino === "asignacion") ??
    disponibles[0];
  const asignacion =
    detalle?.asignaciones.find((a) => a.asignacionId === compra) ??
    detalle?.asignaciones.find((a) => a.pagadoCop !== "0") ??
    detalle?.asignaciones[0];
  const grafo = useMemo(
    () =>
      vivo && detalle
        ? grafoInstancias(detalle, pagos, asignacion?.asignacionId ?? "")
        : grafoTipos(disponibles),
    [vivo, detalle, pagos, asignacion, disponibles],
  );
  const nodo =
    grafo.nodos.find((n) => n.id === objeto) ??
    (vivo ? grafo.nodos[1] : undefined);
  const relacionadas = disponibles.filter((a) =>
    grafo.aristas.some(
      (e) => e.id === a.id && (e.origen === objeto || e.destino === objeto),
    ),
  );

  return (
    <>
      <div className="herramientas">
        <div className="capas">
          <button
            type="button"
            aria-pressed={!vivo}
            onClick={() => {
              modo(false);
              enfocar("");
            }}
          >
            Contratos
          </button>
          {detalle && (
            <button
              type="button"
              aria-pressed={vivo}
              onClick={() => {
                modo(true);
                enfocar("");
              }}
            >
              Instancias en vivo
            </button>
          )}
        </div>
        {vivo ? (
          <select
            aria-label="Asignación"
            value={asignacion?.asignacionId ?? ""}
            onChange={(e) => {
              cambiar(e.target.value);
              enfocar("");
            }}
          >
            {detalle?.asignaciones.map((a) => (
              <option key={a.asignacionId} value={a.asignacionId}>
                {a.concepto}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label="Filtrar por rol"
            value={rol}
            onChange={(e) => {
              filtrar(e.target.value);
              enfocar("");
            }}
          >
            <option value="">Todos los roles</option>
            {[...new Set(acciones.flatMap((a) => a.roles))].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        )}
      </div>
      <div className="escena">
        <div>
          {grafo.nodos.length ? (
            <Red
              grafo={grafo}
              seleccion={nodo?.id ?? accion?.id}
              activar={enfocar}
              elegirAccion={(valor) => {
                elegir(valor);
                enfocar("");
              }}
            />
          ) : (
            <p>Sin asignaciones vigentes.</p>
          )}
          <p className="nota">
            {vivo
              ? "Selecciona un objeto para consultar su detalle."
              : "Selecciona un objeto para explorar sus acciones. Cada decisión queda registrada en un evento."}
          </p>
        </div>
        <aside className="vidrio panel">
          {!vivo && (
            <select
              aria-label="Contrato de acción"
              value={nodo ? "" : accion?.id}
              onChange={(e) => {
                elegir(e.target.value);
                enfocar("");
              }}
            >
              <option disabled value="">
                Elegir acción
              </option>
              {disponibles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.titulo}
                </option>
              ))}
            </select>
          )}
          {nodo ? (
            <>
              <div className="ceja">{vivo ? "Instancia" : "Objeto"}</div>
              <h2>{nodo.nombre}</h2>
              {vivo ? (
                <ul className="lista">
                  {grafo.nodos.map((n) => (
                    <li key={n.id} className={n.alerta ? "bloqueo" : ""}>
                      <button
                        type="button"
                        aria-pressed={n === nodo}
                        onClick={() => enfocar(n.id)}
                      >
                        {n.nombre}
                      </button>{" "}
                      {n.detalle}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="lista">
                  {relacionadas.map((a) => (
                    <button
                      type="button"
                      key={a.id}
                      onClick={() => {
                        elegir(a.id);
                        enfocar("");
                      }}
                    >
                      {a.titulo} →
                    </button>
                  ))}
                  {!relacionadas.length &&
                    "El ejecutor registra las alertas de cada decisión."}
                </div>
              )}
            </>
          ) : (
            !vivo &&
            accion && (
              <div key={accion.id} className="entrada">
                <div className="ceja">{accion.id}</div>
                <h2>{accion.titulo}</h2>
                <p className="nota">{accion.descripcion}</p>
                <div className="rotulo">Roles autorizados</div>
                <p className="nota">{accion.roles.join(" · ")}</p>
                <div className="rotulo">Campos de entrada</div>
                <ul className="lista campos">
                  {accion.campos.map((c) => (
                    <li key={c.nombre} className="fila">
                      <span>{c.etiqueta}</span>
                      <small>
                        {c.tipo}
                        {c.requerido ? "" : " · opcional"}
                      </small>
                    </li>
                  ))}
                </ul>
              </div>
            )
          )}
        </aside>
      </div>
    </>
  );
}
