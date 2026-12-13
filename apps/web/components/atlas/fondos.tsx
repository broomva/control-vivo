"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cobertura,
  fondos,
  pagosInformados,
  semanaIso,
  textoCobertura,
} from "@/lib/atlas/fondos";
import { conDecisiones, textoPublico } from "@/lib/atlas/reproduccion";
import type { Capa, Sismo } from "@/lib/atlas/sismo";
import { formatearPorcentaje, sumarCop } from "@/lib/formato";
import { Pesos, usePausa } from "./base";
import { Diagrama, Selector, useDiagrama } from "./diagrama";
import { Registros } from "./registros";
import { Alcance, Comparar } from "./simulacion";

export function Fondos({ datos }: { datos: Sismo }) {
  const [seleccion, elegir] = useState("");
  const [indice, cambiar] = useState<number>();
  const panel = useRef<HTMLElement>(null);
  const recorridos = useRef<HTMLSelectElement>(null);
  const [abierto, abrir] = useState(false);
  const [control, comparar] = useState(false);
  const [replay, reproducir] = useState(false);

  const pausa = usePausa();
  const { flujo, contratos, meta, semanas, reproduccion } = datos;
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
  const simulacion = control ? reproduccion : undefined;
  const capas = useMemo<Capa[]>(
    () =>
      simulacion ? [...flujo.capas.slice(0, -1), "decision"] : flujo.capas,
    [simulacion, flujo],
  );
  const red = useMemo(() => {
    const observado = fondos(flujo, filas, completo);
    return simulacion ? conDecisiones(observado, filas, simulacion) : observado;
  }, [flujo, filas, completo, simulacion]);
  const vista = useDiagrama(red, capas, seleccion);
  const { foco, ids } = vista;
  const lista = foco ? filas.filter((c) => ids?.has(c.id)) : filas;
  const valor = completo
    ? meta.totales.valorCop
    : sumarCop(...filas.map((c) => c.valorCop));
  const pagos = useMemo(() => pagosInformados(filas), [filas]);
  const alcance = useMemo(() => cobertura(filas, meta.totales), [filas, meta]);
  const numero = foco
    ? lista.length
    : completo
      ? meta.totales.contratos
      : filas.length;
  const abrirPanel = useCallback(() => {
    abrir(true);
    if (
      location.hash === "#contratos" ||
      matchMedia("(max-width: 1100px)").matches
    ) {
      requestAnimationFrame(() => {
        panel.current?.focus({ preventScroll: true });
        panel.current?.scrollIntoView({ block: "start" });
      });
    }
  }, []);
  useEffect(() => {
    function seguirAncla(evento?: HashChangeEvent) {
      // Una transición pendiente de Next al cerrar puede haber quitado
      // el fragmento entre la navegación y la entrega de hashchange.
      const url = new URL(evento?.newURL ?? location.href);
      if (url.hash !== "#contratos") return;
      if (!location.hash && url.href === location.href + url.hash)
        history.replaceState(null, "", url);
      if (location.hash === url.hash) abrirPanel();
    }
    seguirAncla();
    window.addEventListener("hashchange", seguirAncla);
    return () => window.removeEventListener("hashchange", seguirAncla);
  }, [abrirPanel]);
  function cerrarPanel() {
    abrir(false);
    if (location.hash === "#contratos")
      history.replaceState(null, "", location.pathname + location.search);
  }
  function seguir(id: string) {
    elegir(id);
    if (id) abrirPanel();
    else cerrarPanel();
  }
  return (
    <>
      <div className="herramientas">
        {reproduccion ? (
          <Comparar
            activo={control}
            cambiar={(activo) => {
              seguir("");
              comparar(activo);
            }}
          />
        ) : (
          <span>Selecciona un nodo para seguir el dinero hasta el pago.</span>
        )}
        <Selector
          ref={recorridos}
          capas={capas}
          red={red}
          seleccion={foco?.id ?? ""}
          elegir={seguir}
        />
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
          {pagos.pagado === null ? (
            <strong>Sin información</strong>
          ) : (
            <strong className="ok">
              <Pesos valor={pagos.pagado} />
            </strong>
          )}
        </div>
        <div>
          Avance del pago{" "}
          <strong>
            {pagos.avance === null
              ? "Sin información"
              : formatearPorcentaje(pagos.avance)}
          </strong>
        </div>
        <button
          type="button"
          aria-expanded={abierto}
          onClick={() => (abierto ? cerrarPanel() : abrirPanel())}
        >
          {abierto
            ? "Cerrar lista"
            : `Ver ${numero} ${numero === 1 ? "contrato" : "contratos"}`}{" "}
          ↗
        </button>
      </div>
      {alcance && (
        <p className="nota">
          {alcance.pagos !== null && "Pago y avance según "}
          {textoCobertura(alcance.pagos, alcance.total)}.{" "}
          {alcance.facturas === null
            ? "Cobertura de facturación desconocida."
            : `Facturación reportada en ${alcance.facturas} de ${alcance.total}.`}
          {alcance.pagos !== null &&
            alcance.pagos < alcance.total &&
            " Los tramos con datos incompletos se muestran sin partículas."}
        </p>
      )}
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
      {simulacion && <Alcance motor={simulacion} />}
      <div className={abierto ? "con-lista" : ""}>
        <div>
          <Diagrama
            vista={vista}
            total={valor}
            elegir={seguir}
            alcance={alcance}
          />
          <p className="nota">
            El ancho representa el valor en cada tramo. A mayor proporción
            pagada, mayor velocidad. Sin pago, el punto se detiene. Se acumulan
            firmas por semana y pagos reportados al corte, sin fechas de giro.
            En contratos con varias fuentes la velocidad usa el avance del
            contrato.
          </p>
        </div>
        {abierto && (
          <aside
            id="contratos"
            ref={panel}
            tabIndex={-1}
            className="panel lateral"
          >
            <div className="fila">
              <strong>{foco?.etiqueta ?? "Todos los contratos"}</strong>
              <button
                type="button"
                onClick={() => {
                  seguir("");
                  recorridos.current?.focus();
                }}
              >
                Limpiar
              </button>
            </div>
            <Registros key={foco?.id} filas={lista} reproduccion={simulacion} />
          </aside>
        )}
      </div>
      {meta.advertencias.length > 0 && (
        <details className="nota">
          <summary>Alcance de los datos</summary>
          {meta.advertencias.map((a) => {
            // Emergencias V2 está documentada pero no figura en meta.fuentes.
            const referencia = " (2343-nuqp)";
            return (
              <p key={a}>
                {a.includes(referencia) && <strong>Fuente excluida · </strong>}
                {textoPublico(a.replaceAll(referencia, ""), meta.fuentes)}
              </p>
            );
          })}
        </details>
      )}
    </>
  );
}
