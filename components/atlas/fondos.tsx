"use client";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  claveEstado,
  compactar,
  fondos,
  semanaIso,
  titulos,
} from "@/lib/atlas/fondos";
import type { Sismo } from "@/lib/atlas/sismo";
import {
  formatearCop as cop,
  formatearPorcentaje,
  proporcionBps,
  sumarCop,
} from "@/lib/formato";
import { Pesos, usePausa } from "./base";
import { Cintas } from "./cintas";
import { Registros } from "./registros";

export function Fondos({
  datos,
  real,
  children,
  controles,
}: {
  datos: Sismo;
  real: boolean;
  children: ReactNode;
  controles: ReactNode;
}) {
  const [seleccion, elegir] = useState("");
  const [indice, cambiar] = useState<number>();
  const [abierto, abrir] = useState(false);
  const [control, comparar] = useState(false);
  const [replay, reproducir] = useState(false);
  const [movil, ajustar] = useState(false);
  const pausa = usePausa();
  const { flujo, contratos, meta, semanas } = datos;
  const serie = useMemo(
    () =>
      [
        ...new Set([
          ...semanas
            .map((s) => s.semana)
            .filter((s) => /^\d{4}-W\d{2}$/.test(s)),
          ...contratos.map((c) => semanaIso(c.firmadoEn)),
        ]),
      ].sort(),
    [contratos, semanas],
  );
  const fin = serie.length - 1;
  const posicion = indice ?? fin;
  const semana = serie[posicion];
  const completo = posicion === fin;
  useEffect(() => {
    const medio = matchMedia("(max-width: 860px)");
    const adaptar = () => ajustar(medio.matches);
    adaptar();
    medio.addEventListener("change", adaptar);
    return () => medio.removeEventListener("change", adaptar);
  }, []);
  useEffect(() => {
    if (!replay || pausa || completo) return;
    const reloj = setTimeout(() => cambiar(posicion + 1), 1050);
    return () => clearTimeout(reloj);
  }, [posicion, replay, pausa, completo]);
  const filas = useMemo(
    () =>
      completo
        ? contratos
        : contratos.filter((c) => semanaIso(c.firmadoEn) <= semana),
    [completo, contratos, semana],
  );
  const red = useMemo(
    () => fondos(flujo, filas, completo),
    [flujo, filas, completo],
  );
  const { pasos, columnas, porNodo } = useMemo(
    () => compactar(red, flujo.capas, seleccion, movil ? 3 : 5),
    [red, flujo, seleccion, movil],
  );
  const foco = columnas.flat().find((n) => n.id === seleccion);
  const ids = foco ? porNodo.get(foco.id) : undefined;
  const lista = foco ? filas.filter((c) => ids?.has(c.id)) : filas;
  const valor = completo
    ? meta.totales.valorCop
    : sumarCop(...filas.map((c) => c.valorCop));
  const pagado = completo
    ? meta.totales.pagadoCop
    : sumarCop(...filas.map((c) => c.pagadoCop));
  const numero = foco
    ? lista.length
    : completo
      ? meta.totales.contratos
      : filas.length;
  const destino = flujo.nodos.find(
    (n) => n.capa === "estado" && claveEstado(n) === "pagado",
  );
  function seguir(id: string) {
    elegir(id);
    abrir(!!id);
  }
  return (
    <>
      <div className="herramientas">
        <div className="capas">
          <button
            type="button"
            aria-pressed={!control}
            onClick={() => comparar(false)}
          >
            Lo que ve hoy el Estado
          </button>
          <button
            type="button"
            aria-pressed={control}
            onClick={() => comparar(true)}
          >
            Lo que vería con Control Vivo
          </button>
        </div>
        <select
          aria-label="Seguir el peso por nodo"
          value={foco?.id ?? ""}
          onChange={(e) => seguir(e.target.value)}
        >
          <option value="">Todos los recorridos</option>
          {flujo.capas.map((c) => (
            <optgroup key={c} label={titulos[c]}>
              {red.nodos
                .filter((n) => n.capa === c && n.valorCop !== "0")
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.etiqueta}
                  </option>
                ))}
            </optgroup>
          ))}
          {foco?.id.startsWith("grupo:") && (
            <option value={foco.id}>{foco.etiqueta}</option>
          )}
        </select>
      </div>
      <div className="resumen-fondos">
        <div>
          Contratado{" "}
          <strong>
            <Pesos valor={valor} />
          </strong>
        </div>
        <div>
          Pagado al corte{" "}
          <strong className="ok">
            <Pesos valor={pagado} />
          </strong>
        </div>
        <div>
          Avance del pago{" "}
          <strong>{formatearPorcentaje(proporcionBps(pagado, valor))}</strong>
        </div>
        <button type="button" onClick={() => abrir(!abierto)}>
          {abierto
            ? "Cerrar lista"
            : `Ver ${numero} ${numero === 1 ? "contrato" : "contratos"}`}{" "}
          ↗
        </button>
      </div>
      <div className="reloj">
        <button
          type="button"
          disabled={pausa}
          onClick={() => {
            if (completo) cambiar(0);
            reproducir(completo || !replay);
          }}
        >
          {replay && !completo && !pausa ? "Ⅱ Detener" : "▷ Reproducir"}
        </button>
        <input
          aria-label="Semana de firma acumulada"
          aria-valuetext={semana}
          type="range"
          min={0}
          max={fin}
          value={posicion}
          onChange={(e) => {
            reproducir(false);
            cambiar(e.target.valueAsNumber);
          }}
        />
        <output>{semana}</output>
      </div>
      {control &&
        (controles ?? (
          <p className="nota">Sin datos de controles en este espacio.</p>
        ))}
      <div className={abierto ? "con-lista" : ""}>
        <div>
          <div className="sankey trama">
            <Cintas
              pasos={pasos}
              total={valor}
              seleccion={foco?.id ?? ""}
              ids={ids}
              pagado={destino?.id ?? ""}
            />
            {columnas.map((columna, i) => (
              <section key={flujo.capas[i]}>
                <h2 className="rotulo">{titulos[flujo.capas[i]]}</h2>
                {columna.map((n) => {
                  const iluminado =
                    !foco ||
                    n.id === foco.id ||
                    (n.capa !== foco.capa &&
                      [...(porNodo.get(n.id) ?? [])].some((id) =>
                        ids?.has(id),
                      ));
                  return (
                    <button
                      type="button"
                      key={n.id}
                      className={`vidrio ${iluminado ? "" : "apagado"} ${n.id === destino?.id ? "ok" : ""}`}
                      data-fondo={n.id}
                      title={`${n.etiqueta} · ${cop(n.valorCop)}`}
                      aria-pressed={n.id === foco?.id}
                      onClick={() => seguir(n === foco ? "" : n.id)}
                    >
                      <span>{n.etiqueta}</span>
                      <strong>{cop(n.valorCop)}</strong>
                    </button>
                  );
                })}
              </section>
            ))}
          </div>
          <p className="nota">
            El ancho representa el valor en cada tramo. A mayor proporción
            pagada, mayor velocidad. Sin pago, el punto se detiene. Se acumulan
            firmas por semana y pagos reportados al corte, sin fechas de giro.
            En contratos con varias fuentes la velocidad usa el avance del
            contrato.
          </p>
        </div>
        {abierto && (
          <aside className="panel vidrio lateral">
            <div className="fila">
              <strong>{foco?.etiqueta ?? "Todos los contratos"}</strong>
              <button type="button" onClick={() => seguir("")}>
                Limpiar
              </button>
            </div>
            <Registros key={foco?.id} filas={lista} real={real} />
          </aside>
        )}
      </div>
      {meta.advertencias.length > 0 && (
        <details className="nota">
          <summary>Alcance de los datos</summary>
          {meta.advertencias.map((a) => (
            <p key={a}>{a}</p>
          ))}
        </details>
      )}
      {control && children && (
        <section className="espacio-demo">
          <h2 className="ceja">Flujo de la plataforma · Demo ficticia</h2>
          {children}
        </section>
      )}
    </>
  );
}
