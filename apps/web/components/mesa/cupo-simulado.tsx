"use client";

import { useState } from "react";
import {
  formatearCop,
  formatearPorcentaje,
  proporcionBps,
} from "@/lib/formato";
import { topeCop } from "@/packages/ontology/src/cupo";

export function CupoSimulado({
  bases,
  rubros,
}: {
  bases: { semana: string; valor: string }[];
  rubros: { nombre: string; bps: number }[];
}) {
  const [seleccion, cambiar] = useState(bases.length - 1);
  const [rubro, elegir] = useState(0);
  if (!bases.length || !rubros.length) return null;
  const indice = indiceActivo(seleccion, bases.length);
  const { bps } = rubros[rubro] ?? rubros[0];
  const serie = bases.map(({ valor, semana }) => ({
    semana,
    valor,
    tope: String(topeCop(BigInt(valor), bps)),
  }));
  const final = serie[serie.length - 1];
  const actual = serie[indice];
  return (
    <div className="mv-simulador">
      <div>
        <div className="mv-linea">
          <select
            aria-label="Rubro de la simulación"
            value={rubro}
            onChange={(e) => elegir(Number(e.target.value))}
          >
            {rubros.map(({ nombre, bps }, i) => (
              <option key={nombre} value={i}>
                {nombre} · {formatearPorcentaje(bps)}
              </option>
            ))}
          </select>
          <select
            aria-label="Acumular contratos hasta la semana"
            value={indice}
            onChange={(e) => cambiar(Number(e.target.value))}
          >
            {bases.map(({ semana }, i) => (
              <option key={semana} value={i}>
                Hasta {semana}
              </option>
            ))}
          </select>
        </div>
        <output className="mv-grande">
          {formatearCop(actual.tope)}
          <span>
            Tope simulado · {formatearPorcentaje(bps)} de{" "}
            {formatearCop(actual.valor)} firmados
          </span>
        </output>
      </div>
      <div>
        <div className="mv-histograma" aria-hidden="true">
          {serie.map(({ semana, tope }, i) => (
            <i
              key={semana}
              title={`${semana} · ${formatearCop(tope)}`}
              data-elegida={i === indice}
              style={{ height: `${proporcionBps(tope, final.tope) / 100}%` }}
            />
          ))}
        </div>
        <div className="mv-eje">
          <span>{serie[0].semana}</span>Tope acumulado
          <span>{final.semana}</span>
        </div>
      </div>
    </div>
  );
}

export function indiceActivo(seleccion: number, cantidad: number) {
  return Math.max(0, Math.min(seleccion, cantidad - 1));
}
