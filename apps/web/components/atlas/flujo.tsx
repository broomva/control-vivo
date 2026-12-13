"use client";
import type { Tablero } from "@control-vivo/ontology";
import { useState } from "react";
import type { Detalle } from "@/lib/atlas/datos";
import { flujo } from "@/lib/atlas/flujo";
import {
  formatearCop as cop,
  mayorCop,
  formatearPorcentaje as porcentaje,
  proporcionBps,
  sumarCop,
} from "@/lib/formato";
import type { ResumenPublico } from "@/lib/lecturas";
import { TablaEnlaces } from "./alternativa";
import { Icono, Pesos } from "./base";
import { type Canal, Canales } from "./canales";

const fraccion = (monto: string, total: string) =>
  proporcionBps(monto, total) / 10000;
export function Flujo({
  tablero,
  detalle,
  resumen,
}: {
  tablero: Tablero;
  detalle?: Detalle;
  resumen: ResumenPublico;
}) {
  const [retiro, retirar] = useState("");
  const [todos, expandir] = useState(false);
  const [elegido, elegir] = useState("");
  const [codigo, seleccionar] = useState("");
  const { actores, rubros, proveedores, total, asignado, pagado } = flujo(
    tablero,
    detalle,
    retiro,
  );
  const conGasto = rubros.filter((r) => r.usado !== "0" || r.congelado);
  const visibles = todos || !conGasto.length ? rubros : conGasto;
  const foco = visibles.find((r) => r.rubroId === elegido);
  // Se conserva la escala al variar el total para que el desplazamiento
  // del tope también sea visible en las actualizaciones de la Mesa.
  const [baseInicial] = useState(() =>
    tablero.rubros.reduce((max, r) => mayorCop(max, r.topeCop), "0"),
  );
  const escala = rubros.reduce(
    (max, r) => mayorCop(max, mayorCop(r.topeCop, r.usado)),
    baseInicial,
  );
  const bloqueos = detalle?.alertas.filter((a) => a.nivel === "bloqueo") ?? [];
  const codigos = [...new Set(bloqueos.map((a) => a.codigo))];
  const incidente =
    bloqueos.find((a) => a.codigo === codigo) ??
    bloqueos.find((a) => a.codigo.includes("DUPLICADA")) ??
    bloqueos[0];
  const canales: Canal[] = [];
  const nombres = new Map<string, string>([
    ["origen", "Aportes"],
    ["total", "Fondo común"],
    ["destino", "Asignaciones"],
    ["pagado", "Pagado"],
  ]);
  for (const a of actores ?? []) nombres.set(a.actorId, a.nombre);
  for (const r of visibles) nombres.set(r.rubroId, r.nombre);
  for (const p of proveedores ?? []) nombres.set(p.proveedorId, p.nombre);
  const filas: {
    desde: string;
    hasta: string;
    monto: string;
    cantidad?: number;
  }[] = [];
  function conectar(
    desde: string,
    hasta: string,
    monto: string,
    base: string,
    tipo?: Canal["tipo"],
  ) {
    const cantidad =
      proveedores
        ?.find((p) => p.proveedorId === desde)
        ?.compras.filter((c) => c.pagadoCop !== "0").length ??
      (proveedores?.some((p) => p.proveedorId === hasta) ? 1 : undefined);
    filas.push({
      desde: nombres.get(desde) ?? "Origen",
      hasta: nombres.get(hasta) ?? "Destino",
      monto,
      cantidad,
    });
    canales.push({ desde, hasta, peso: fraccion(monto, base), tipo });
  }
  if (actores)
    for (const a of actores)
      conectar(a.actorId, "total", retiro === a.actorId ? "0" : a.monto, total);
  else conectar("origen", "total", total, total);
  for (const r of visibles) {
    conectar("total", r.rubroId, r.tope, total);
    if (!proveedores) conectar(r.rubroId, "destino", r.usado, asignado);
  }
  if (proveedores)
    for (const p of proveedores) {
      for (const a of p.compras)
        conectar(a.rubroId, p.proveedorId, a.montoCop, asignado);
      conectar(p.proveedorId, "pagado", p.pagado, pagado, "pago");
    }
  else conectar("destino", "pagado", pagado, asignado, "pago");
  const prueba = actores?.find((a) => a.actorId === retiro);
  return (
    <>
      <div className="herramientas">
        <div className="leyenda">
          <span>● Comprometido</span>
          <span>
            ▰ Asignado <strong>{cop(asignado)}</strong>
          </span>
          <span className="ok">Pagado</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {!!actores?.length && (
            <select
              aria-label="Probar el retiro de un aporte"
              value={prueba?.actorId ?? ""}
              onChange={(e) => retirar(e.target.value)}
            >
              <option value="">Probar retiro de aporte</option>
              {actores.map((a) => (
                <option key={a.actorId} value={a.actorId}>
                  Sin {a.nombre}
                </option>
              ))}
            </select>
          )}
          {conGasto.length > 0 && conGasto.length < rubros.length && (
            <button type="button" onClick={() => expandir(!todos)}>
              {todos ? "Solo con gasto" : `Ver los ${rubros.length} rubros`}
            </button>
          )}
        </div>
      </div>
      {prueba && (
        <div className="aviso revision">
          Ejercicio local · Se excluyen {cop(prueba.monto)} de {prueba.nombre}.
          No cambia el presupuesto.{" "}
          <button type="button" onClick={() => retirar("")}>
            Restablecer
          </button>
        </div>
      )}
      <div className="circuito trama">
        <TablaEnlaces
          titulo="Aportes, cupos, asignaciones y pagos"
          filas={filas}
        />
        <Canales canales={canales} />
        <section>
          <h2>Aportes</h2>
          {actores ? (
            actores.map((a) => (
              <div key={a.actorId} data-nodo={a.actorId} className="entidad">
                <Icono tipo="actor" />
                <span>{a.nombre}</span>
                <strong>
                  {retiro === a.actorId ? "Retirado" : cop(a.monto)}
                </strong>
              </div>
            ))
          ) : (
            <div data-nodo="origen" className="entidad">
              <Icono tipo="actor" />
              Todos los actores
            </div>
          )}
          {actores?.length === 0 && "Sin aportes vigentes"}
        </section>
        <section>
          <h2>Total común</h2>
          <div className="anillo panel" data-nodo="total">
            <svg aria-hidden="true" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="47"
                fill="none"
                stroke="var(--linea)"
                strokeWidth="3"
              />
              <circle
                cx="50"
                cy="50"
                r="47"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                pathLength="100"
                strokeDasharray={`${100 * fraccion(asignado, total)} 100`}
                strokeLinecap="round"
              />
            </svg>
            <strong>
              <Pesos valor={total} />
            </strong>
            <small>{porcentaje(proporcionBps(asignado, total))} asignado</small>
          </div>
        </section>
        <section>
          <h2>Rubros · Cupo dinámico</h2>
          {visibles.map((r) => (
            <button
              type="button"
              key={r.rubroId}
              data-nodo={r.rubroId}
              className={`compuerta ${r.congelado ? "excedido" : ""}`}
              aria-pressed={foco === r}
              onClick={() => elegir(foco === r ? "" : r.rubroId)}
            >
              <span className="fila">
                <strong>{r.nombre}</strong>
                <span>{porcentaje(r.topeBps)}</span>
              </span>
              <span className="barra">
                <span
                  style={{ width: `${100 * fraccion(r.usado, escala)}%` }}
                />
                <i style={{ left: `${100 * fraccion(r.tope, escala)}%` }} />
              </span>
              <span className="fila">
                <span>{cop(r.usado)}</span>
                <span>
                  de <Pesos valor={r.tope} />
                </span>
              </span>
              {r.congelado ? (
                <strong className="bloqueo">
                  Congelado · {cop(r.exceso)} sin respaldo
                </strong>
              ) : r.libre === "0" && r.tope !== "0" ? (
                <strong className="revision">Cupo agotado</strong>
              ) : null}
              {foco === r && (
                <span>
                  Disponible {cop(r.libre)} · Pagado {cop(r.pagadaCop)}
                </span>
              )}
            </button>
          ))}
        </section>
        <section>
          <h2>Proveedores</h2>
          {proveedores ? (
            proveedores.map((p) => (
              <div
                key={p.proveedorId}
                className="entidad"
                data-nodo={p.proveedorId}
              >
                {p.nombre}
                <strong>{cop(p.monto)}</strong>
                {foco && p.compras.some((a) => a.rubroId === foco.rubroId) && (
                  <small className="ok">
                    Pagado en este rubro{" "}
                    {cop(
                      sumarCop(
                        ...p.compras
                          .filter((a) => a.rubroId === foco.rubroId)
                          .map((a) => a.pagadoCop),
                      ),
                    )}
                  </small>
                )}
              </div>
            ))
          ) : (
            <div className="entidad" data-nodo="destino">
              Asignaciones totales<strong>{cop(asignado)}</strong>
            </div>
          )}
          {proveedores?.length === 0 && "Sin asignaciones"}
        </section>
        <section>
          <h2>Pagado por la Mesa</h2>
          <div className="destino" data-nodo="pagado">
            <Icono tipo="pago" />
            <strong>{cop(pagado)}</strong>
            <small>de {cop(tablero.facturadoCop)} facturados</small>
            {resumen.conReproduccion && (
              <small>Reproducción del motor · SECOP II</small>
            )}
          </div>
        </section>
      </div>
      <p className="nota">
        La marca vertical indica el tope de cada rubro. Se recalcula sobre el
        total común cuando entra o sale un aporte.
      </p>
      <div className="incidentes">
        <div>
          <strong className="bloqueo">
            <Icono tipo="bloqueo" /> {resumen.intentosBloqueados} intentos
            bloqueados
          </strong>
          <p>Detenidos antes de mover el dinero.</p>
        </div>
        {incidente ? (
          <>
            <div className="freno" key={incidente.id}>
              <Canales
                canales={[
                  {
                    desde: "origen",
                    hasta: "fin",
                    peso: 0.05,
                    tipo: "bloqueo",
                  },
                ]}
              />
              <span data-nodo="origen">Intento</span>
              <strong data-nodo="fin" className="bloqueo">
                {rubros.find((r) => r.rubroId === incidente.rubroId)?.nombre ??
                  incidente.actionId?.split(".")[0] ??
                  "Control"}
              </strong>
            </div>
            <select
              aria-label="Bloqueos recientes por código"
              value={incidente.codigo}
              onChange={(e) => seleccionar(e.target.value)}
            >
              {codigos.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </>
        ) : (
          <span>{resumen.accionesRegistradas} acciones registradas</span>
        )}
      </div>
    </>
  );
}
