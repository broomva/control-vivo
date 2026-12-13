"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { type ComponentProps, useEffect, useState } from "react";
import { AlAcercarse } from "@/components/al-acercarse";
import { formatearCop as cop, mayorCop, proporcionBps } from "@/lib/formato";
import { Panel, Tabla } from "./panel";

const Mapa = dynamic(
  () => import("@/components/atlas/mapa").then((m) => m.Mapa),
  {
    loading: () => <p>Cargando mapa…</p>,
  },
);

type Sede = ComponentProps<typeof Mapa>["lista"][number] & {
  ipm: number | null;
  porHogar: string | null;
};
export function Geografia({
  sedes,
  fuente,
  censo,
  ampliado,
  publico = false,
}: {
  sedes: Sede[];
  fuente: string;
  censo?: string;
  ampliado: boolean;
  publico?: boolean;
}) {
  const [codigo, elegir] = useState("");
  const lugar = sedes.find((s) => s.divipola === codigo) ?? sedes[0];
  const inicial = lugar?.divipola;
  useEffect(() => {
    if (inicial && !codigo) elegir(inicial);
  }, [codigo, inicial]);
  if (!lugar) return null;
  const puntos = sedes.filter(
    (s): s is Sede & { ipm: number; porHogar: string } =>
      s.ipm !== null && s.porHogar !== null,
  );
  const tope = puntos.reduce((a, p) => mayorCop(a, p.porHogar), "0");
  const max = Math.max(1, ...puntos.map((p) => p.ipm));
  const x = (p: (typeof puntos)[number]) => 14 + (330 * p.ipm) / max;
  const y = (p: (typeof puntos)[number]) =>
    206 - (172 * proporcionBps(p.porHogar, tope)) / 10000;
  const rotulos = puntos
    .filter((p, i) => p.divipola === lugar.divipola || i < 3)
    .sort((a, b) => y(a) - y(b));
  return (
    <>
      <Panel
        id="territorio"
        clase="mv-siete"
        titulo="¿Dónde se contrató?"
        fuente={`${fuente} · Natural Earth · DANE DIVIPOLA (CC BY-SA 4.0)`}
        vista={publico ? null : "cobertura"}
      >
        <div className="mv-linea">
          <strong>{sedes.length} municipios</strong>
          <select
            aria-label="Municipio de la entidad"
            value={lugar.divipola}
            onChange={(e) => elegir(e.target.value)}
          >
            {sedes.map((s) => (
              <option key={s.divipola} value={s.divipola}>
                {s.municipio} · {s.departamento}
              </option>
            ))}
          </select>
        </div>
        <div className="atlas mv-mapa">
          <AlAcercarse altura={340} aviso="Mapa de sedes de las entidades">
            <Mapa lista={sedes} seleccion={codigo} elegir={elegir} />
          </AlAcercarse>
        </div>
        <p aria-live="polite">
          {lugar.municipio} · {cop(lugar.valorCop)} contratados ·{" "}
          {lugar.contratos} contratos
        </p>
        <p>
          Se ubica la entidad contratante. La entrega puede ocurrir en otro
          lugar.
        </p>
      </Panel>
      {puntos.length > 0 && (
        <Panel
          id="necesidad"
          clase="mv-cinco"
          titulo="Pobreza y contratación"
          fuente={censo ? `${fuente} · ${censo}` : fuente}
          vista={publico ? null : "cobertura"}
        >
          <div className="mv-linea">
            <strong>
              {lugar.porHogar !== null ? cop(lugar.porHogar) : "Sin dato"}
            </strong>
            <span>por hogar · {lugar.municipio}</span>
          </div>
          <svg
            className="mv-dispersion"
            viewBox="0 0 360 247"
            aria-label="Índice de pobreza multidimensional frente al valor contratado por hogar. Datos en la tabla."
            role="img"
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <path
                key={i}
                d={`M 14 ${206 - i * 43} H 344`}
                stroke="var(--linea)"
              />
            ))}
            <text x="14" y="22">
              {cop(tope)}
            </text>
            <text x="14" y="226">
              0
            </text>
            <text x="344" y="226" textAnchor="end">
              {`${String(max).replace(".", ",")} % IPM →`}
            </text>
            {puntos.map((p) => {
              const activo = p.divipola === lugar.divipola;
              return (
                <circle
                  key={p.divipola}
                  r={activo ? 6 : 3.6}
                  cx={x(p)}
                  cy={y(p)}
                  fill="var(--municipio)"
                  opacity={activo ? 1 : 0.52}
                >
                  <title>{`${p.municipio} · ${String(p.ipm).replace(".", ",")} % · ${cop(p.porHogar)}`}</title>
                </circle>
              );
            })}
            {rotulos.map((p, i) => {
              const altura = 56 + 22 * i;
              const activo = p.divipola === lugar.divipola;
              const fin = x(p) < 155 ? 164 : 150;
              return (
                <g key={p.divipola} pointerEvents="none">
                  <path
                    d={`M${x(p)} ${y(p)} L${fin} ${altura}`}
                    stroke="var(--municipio)"
                    strokeOpacity={activo ? 1 : 0.48}
                    fill="none"
                  />
                  <text
                    x={fin + (fin === 164 ? 5 : -5)}
                    y={altura + 4}
                    textAnchor={fin === 164 ? "start" : "end"}
                    fontWeight={activo ? 700 : 450}
                    paintOrder="stroke"
                    stroke="var(--superficie)"
                    strokeWidth="3"
                  >
                    {p.municipio}
                  </text>
                </g>
              );
            })}
          </svg>
          <p>
            Cada punto compara el valor contratado por hogar con el índice de
            pobreza multidimensional (IPM) previo al sismo. El valor por hogar
            no mide transferencias a las familias.
          </p>
          <Tabla
            titulo="Ver municipios"
            campos={["Municipio", "IPM", "COP por hogar"]}
            filas={puntos.map((p) => [
              `${p.municipio} · ${p.departamento}`,
              `${String(p.ipm).replace(".", ",")} %`,
              cop(p.porHogar),
            ])}
          />
        </Panel>
      )}
      <div className="mv-ampliar">
        <Link
          href={
            publico
              ? `/atlas?vista=territorio&municipio=${lugar.divipola}`
              : ampliado
                ? "/mesa#territorio"
                : `/mesa?detalle=territorio&municipio=${lugar.divipola}#municipios`
          }
          prefetch={false}
        >
          {publico
            ? `Ver contratos de ${lugar.municipio} en el Atlas ↗`
            : ampliado
              ? "Cerrar detalle municipal ↑"
              : `Explorar los contratos de ${lugar.municipio} ↓`}
        </Link>
      </div>
    </>
  );
}
