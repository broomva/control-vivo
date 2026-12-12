"use client";
import { useState } from "react";
import { formatearFecha } from "@/lib/formato";
import type { Espina as Cadena, ResumenPublico } from "@/lib/lecturas";
import { Icono } from "./base";

function verificacion(cadena: Cadena, seq: string) {
  if (cadena.integra) return "Verificado";
  if (!cadena.rotaEnSeq) return "Sin verificar";
  if (seq === cadena.rotaEnSeq) return "Ruptura";
  return BigInt(seq) < BigInt(cadena.rotaEnSeq)
    ? "Verificado"
    : "Sin verificar";
}
export function Espina({
  cadena,
  resumen,
  avisos,
}: {
  cadena?: Cadena;
  resumen: ResumenPublico;
  avisos: { actionId: string | null; creadoEn: string; codigo: string }[];
}) {
  const [seq, seleccionar] = useState("");
  if (!cadena)
    return (
      <section className="vidrio panel">
        <div className="ceja">Vista agregada</div>
        <h2>{resumen.accionesRegistradas} acciones registradas</h2>
        <p className="bloqueo">
          {resumen.intentosBloqueados} intentos bloqueados
        </p>
        <p className="nota">
          Ingresa a la Mesa para verificar la cadena y recorrer cada evento.
        </p>
      </section>
    );
  const eventos = cadena.eventos.slice().reverse();
  const actual = eventos.find((e) => e.seq === seq) ?? eventos.at(-1);
  if (!actual) return <p>Aún no hay eventos en este espacio.</p>;
  // Ambas lecturas usan la hora de la transacción. Si coinciden varias
  // acciones en el mismo milisegundo no se infiere a cuál pertenece la alerta.
  const codigos = (e: typeof actual) =>
    eventos.some(
      (otro) =>
        otro !== e &&
        otro.actionId === e.actionId &&
        otro.creadoEn === e.creadoEn,
    )
      ? []
      : avisos
          .filter((a) => a.actionId === e.actionId && a.creadoEn === e.creadoEn)
          .map((a) => a.codigo);
  const indice = eventos.indexOf(actual);
  const inicio = Math.max(0, Math.min(indice - 2, eventos.length - 5));
  return (
    <>
      <div className="herramientas">
        <div className={cadena.integra ? "ok" : "bloqueo"}>
          {cadena.integra
            ? "✓ Cadena íntegra"
            : `Ruptura en el evento ${cadena.rotaEnSeq}`}{" "}
          · {cadena.total} eventos
        </div>
        <div className="capas">
          <button
            type="button"
            disabled={!indice}
            onClick={() => seleccionar(eventos[indice - 1].seq)}
          >
            ← Anterior
          </button>
          <button
            type="button"
            disabled={indice === eventos.length - 1}
            onClick={() => seleccionar(eventos[indice + 1].seq)}
          >
            Siguiente →
          </button>
          <button type="button" onClick={() => seleccionar("")}>
            Último
          </button>
        </div>
      </div>
      <div className="trama cadena">
        <div className="fila">
          <h2 className="rotulo">Decisiones · ◆ Alerta</h2>
          <span className="bloqueo">
            {eventos.filter((e) => e.decision === "bloqueado").length} bloqueos
            visibles
          </span>
        </div>
        <div className="tiempo">
          {eventos.map((e) => (
            <button
              key={e.seq}
              type="button"
              className={e.decision}
              data-incidente={codigos(e).length > 0}
              title={`#${e.seq} · ${e.actionId} · ${e.decision} ${codigos(e).join(" · ")}`}
              aria-label={`Evento ${e.seq} · ${e.actionId} · ${e.decision}`}
              aria-pressed={actual === e}
              onClick={() => seleccionar(e.seq)}
            />
          ))}
        </div>
        <input
          type="range"
          aria-label="Recorrer eventos"
          aria-valuetext={`Evento ${actual.seq}`}
          min="0"
          max={eventos.length - 1}
          value={indice}
          onChange={(e) => seleccionar(eventos[e.target.valueAsNumber].seq)}
        />
        <div className="fila">
          <small>{formatearFecha(eventos[0].creadoEn)}</small>
          <small>{formatearFecha(eventos[eventos.length - 1].creadoEn)}</small>
        </div>
        <div className="eslabones">
          {eventos.slice(inicio, inicio + 5).map((e) => (
            <button
              key={e.seq}
              type="button"
              aria-pressed={e === actual}
              onClick={() => seleccionar(e.seq)}
            >
              <span className="fila">
                <Icono tipo="espina" />#{e.seq}
              </span>
              <strong>{e.actionId}</strong>
              <span className={e.decision}>{e.decision}</span>
              <small>{verificacion(cadena, e.seq)}</small>
            </button>
          ))}
        </div>
      </div>
      <section className="vidrio panel ficha">
        <div className="entrada" key={actual.seq}>
          <div className="ceja">
            Evento #{actual.seq} · {verificacion(cadena, actual.seq)}
          </div>
          <h2>{actual.actionId}</h2>
          {codigos(actual).length > 0 && (
            <p className={actual.decision}>◆ {codigos(actual).join(" · ")}</p>
          )}
          <span className={actual.decision}>{actual.decision}</span> ·{" "}
          {actual.rol} · {formatearFecha(actual.creadoEn)}
        </div>
        <div>
          <div className="rotulo">Hash del evento</div>
          <code>{actual.hash}</code>
        </div>
      </section>
    </>
  );
}
