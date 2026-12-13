import { type CSSProperties, useState } from "react";
import { formatearCop } from "@/lib/formato";
import {
  type Caso,
  compacto,
  type Enlace,
  grosor,
  type Nodo,
  red,
  type Tipo,
} from "@/lib/grafo/modelo";
import { colores } from "./colores";
import { Icono } from "./icono";

const ancho = 1200,
  alto = 434;
type Punto = { x: number; y: number };
const posiciones: Record<Tipo, Punto> = {
  fuente: { x: 121, y: 217 },
  entidad: { x: 440, y: 217 },
  contrato: { x: 760, y: 217 },
  pago: { x: 1079, y: 217 },
  municipio: { x: 440, y: 65 },
  rubro: { x: 760, y: 65 },
  proveedor: { x: 1079, y: 65 },
  recibido: { x: 760, y: 369 },
  factura: { x: 1079, y: 369 },
};
function posicion(n: Nodo, c: Caso) {
  const { x, y } = posiciones[n.tipo];
  if (n.tipo !== "fuente") return { x, y };
  const indice = Number(n.id.split("-")[1]);
  return { x, y: y + (indice - (c.fuentes.length - 1) / 2) * 132 };
}
function tramo(p: Punto, q: Punto) {
  const x = (p.x + q.x) / 2;
  return `M${p.x} ${p.y} C${x} ${p.y} ${x} ${q.y} ${q.x} ${q.y}`;
}
function sitio(x: number, y: number, tono: string) {
  return {
    "--x": `${(100 * x) / ancho}%`,
    "--y": `${(100 * y) / alto}%`,
    "--tono": tono,
  } as CSSProperties;
}
const etiquetas: Record<Enlace["accion"], string> = {
  asigna: "Asigna",
  contrata: "Contrata",
  factura: "Factura",
  recibe: "Recibe",
  paga: "Paga",
  sede: "Sede",
  clasifica: "Clasifica",
  adjudica: "Adjudica",
  reporta: "Reporta",
};
const conecta = (e: Enlace, id: string) => e.de === id || e.a === id;

export function Saldo({ nodo, enlaces }: { nodo: Nodo; enlaces: Enlace[] }) {
  const movimientos = enlaces.filter(
    (e) => conecta(e, nodo.id) && e.valor !== null,
  );
  return (
    <div className="ga-saldo">
      <strong>{nodo.titulo}</strong>
      {movimientos.length ? (
        movimientos.map((e) => (
          <span key={e.de + e.a}>
            {e.a === nodo.id ? "Entrada" : "Salida"} · {etiquetas[e.accion]}{" "}
            <b>{formatearCop(e.valor ?? "")}</b>
          </span>
        ))
      ) : (
        <span>Relación sin transferencia registrada</span>
      )}
    </div>
  );
}

export function Plano({
  caso: c,
  seguir,
  filtro,
  abrir,
}: {
  caso: Caso;
  seguir: boolean;
  filtro?: Tipo;
  abrir: (n: Nodo) => void;
}) {
  const { nodos, enlaces } = red(c);
  const [hover, apuntar] = useState("");
  const [foco, enfocar] = useState("");
  const actual = nodos.find((n) => n.id === (hover || foco));
  const seleccion = nodos.filter((n) => n.tipo === filtro);
  const visibles = enlaces.filter(
    (e) => !filtro || seleccion.some((n) => conecta(e, n.id)),
  );
  // El orden de lectura y de tabulación coincide con el recorrido en móvil.
  const enRuta = new Set(
    visibles.filter((e) => e.ruta).flatMap((e) => [e.de, e.a]),
  );
  const orden = nodos.toSorted(
    (a, b) => Number(enRuta.has(b.id)) - Number(enRuta.has(a.id)),
  );
  const puntos = new Map(nodos.map((n) => [n.id, posicion(n, c)]));
  const lineas = visibles.map((e) => {
    const p = puntos.get(e.de),
      q = puntos.get(e.a);
    const destino = nodos.find((n) => n.id === e.a);
    if (!p || !q || !destino) throw new Error("Relación sin nodo");
    const tono = colores[e.de.startsWith("fuente-") ? "fuente" : destino.tipo];
    const activa = actual ? conecta(e, actual.id) : seguir ? e.ruta : true;
    return { e, p, q, tono, activa };
  });
  return (
    <>
      <div className="ga-lienzo">
        <svg
          aria-hidden="true"
          className="ga-lineas"
          viewBox={`0 0 ${ancho} ${alto}`}
          preserveAspectRatio="none"
        >
          {lineas.map(({ e, p, q, tono, activa }) => {
            const d = tramo(p, q);
            return (
              <g
                key={e.de + e.a}
                opacity={activa ? 1 : 0.12}
                stroke={tono}
                fill="none"
              >
                <path
                  d={d}
                  strokeWidth={grosor(e.valor)}
                  strokeDasharray={e.valor === null ? "4 5" : undefined}
                  opacity={seguir && e.ruta ? 1 : 0.54}
                />
                {activa && actual && e.valor !== null && (
                  <path
                    className="ga-pulso"
                    d={d}
                    strokeWidth="5"
                    strokeLinecap="round"
                    pathLength="100"
                  />
                )}
              </g>
            );
          })}
        </svg>
        {lineas.map(({ e, p, q, tono, activa }) => (
          <div
            aria-hidden="true"
            key={e.de + e.a}
            className="ga-tramo"
            data-apagado={!activa}
            style={sitio((p.x + q.x) / 2, (p.y + q.y) / 2, tono)}
            title={e.valor === null ? undefined : formatearCop(e.valor)}
          >
            <span>
              {etiquetas[e.accion]}{" "}
              {p.x === q.x ? (q.y > p.y ? "↓" : "↑") : "→"}
            </span>
            {e.valor !== null && <b>{compacto(e.valor)}</b>}
          </div>
        ))}
        {orden.map((n) => {
          const { x, y } = posicion(n, c);
          const entrada =
            n.tipo === "fuente"
              ? visibles.find((e) => e.de === n.id)
              : n.tipo === "entidad"
                ? undefined
                : visibles.find((e) => e.a === n.id);
          if (
            filtro &&
            !visibles.some((e) => conecta(e, n.id)) &&
            n.tipo !== filtro
          )
            return null;
          const activo =
            n.id === actual?.id ||
            lineas.some((l) => l.activa && conecta(l.e, n.id));
          const senales = c.senales.filter((s) => s.tipo === n.tipo);
          const aviso = senales.length
            ? `${senales.length} ${senales.length === 1 ? "señal" : "señales"}`
            : "";
          return (
            <button
              type="button"
              key={n.id}
              className="ga-nodo"
              style={sitio(x, y, colores[n.tipo])}
              data-tipo={n.tipo}
              data-conecta={
                visibles.some((e) => e.ruta && e.de === n.id) &&
                (n.tipo !== "fuente" ||
                  n.id === `fuente-${c.fuentes.length - 1}`)
              }
              data-apagado={!activo}
              data-seguir={seguir && activo}
              aria-haspopup="dialog"
              aria-label={[`${n.titulo} · ${n.nombre}`, aviso]
                .filter(Boolean)
                .join(" · ")}
              title={n.nombre}
              onMouseEnter={() => apuntar(n.id)}
              onMouseLeave={() => apuntar("")}
              onFocus={() => {
                apuntar("");
                enfocar(n.id);
              }}
              onBlur={() => enfocar("")}
              onClick={() => {
                apuntar("");
                abrir(n);
              }}
            >
              <span className="ga-sello">
                <Icono tipo={n.tipo} />
                {n.titulo}
              </span>
              <strong>{n.nombre}</strong>
              {aviso && <span className="ga-aviso">{aviso}</span>}
              {entrada && (
                <span className="ga-movil">
                  {entrada.valor !== null
                    ? etiquetas[entrada.accion]
                    : n.tipo === "municipio"
                      ? c.departamento
                      : ""}{" "}
                  {entrada.valor !== null ? formatearCop(entrada.valor) : ""}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="ga-pie" aria-live="polite">
        {actual ? (
          <Saldo nodo={actual} enlaces={enlaces} />
        ) : seguir ? (
          <p>
            {c.fuentes.length > 1
              ? "El pago corresponde al contrato completo. El desglose por fuente no está publicado."
              : "La ruta conecta la financiación con el valor pagado registrado."}
          </p>
        ) : (
          <p>
            Selecciona un nodo para consultar su fuente y los importes en COP.
            <span className="ga-leyenda">
              {" "}
              El grosor representa el valor. Las líneas punteadas indican
              contexto.
            </span>
          </p>
        )}
      </div>
    </>
  );
}
