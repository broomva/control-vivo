"use client";
import { useMemo, useState } from "react";
import {
  type ContratoSecop,
  conFactura,
  conPago,
  enlacePublico,
  proveedor,
  type Reproduccion,
} from "@/lib/atlas/sismo";
import { formatearCop as cop } from "@/lib/formato";
import { Resultado } from "./simulacion";

export function Registros({
  filas,
  reproduccion,
}: {
  filas: ContratoSecop[];
  reproduccion?: Reproduccion;
}) {
  const evaluaciones = useMemo(
    () => new Map(reproduccion?.contratos.map((e) => [e.id, e])),
    [reproduccion],
  );
  const [texto, buscar] = useState("");
  const [limite, ampliar] = useState(10);
  const visibles = filas.filter((c) =>
    [c.entidad.nombre, c.entidad.municipio, proveedor(c), c.id]
      .join(" ")
      .toLowerCase()
      .includes(texto.toLowerCase()),
  );
  return (
    <>
      <input
        type="search"
        value={texto}
        aria-label="Buscar en contratos"
        placeholder="Entidad, municipio o proveedor"
        onChange={(e) => buscar(e.target.value)}
      />
      <p className="nota">
        {visibles.length} {visibles.length === 1 ? "contrato" : "contratos"}
      </p>
      <ul className="lista registros">
        {visibles.slice(0, limite).map((c) => {
          const e = evaluaciones.get(c.id);
          const url = enlacePublico(c.url);
          return (
            <li key={c.id}>
              <strong>
                {c.entidad.municipio} · {c.entidad.departamento}
              </strong>
              <p>
                {c.entidad.nombre} → {proveedor(c)}
              </p>
              <small>
                {c.tipoContrato} · {c.firmadoEn.slice(0, 10)}
              </small>
              <p>{cop(c.valorCop)} contratados</p>
              {!conPago(c) ? (
                <p>Pago · Sin información</p>
              ) : (
                <p className="ok">{cop(c.pagadoCop)} pagados</p>
              )}
              {!conFactura(c) && <p>Facturación · Sin información</p>}
              {c.objeto && c.proveedor.tipo === "juridica" && (
                <details>
                  <summary>Objeto del contrato</summary>
                  {c.objeto}
                </details>
              )}
              {e && reproduccion && (
                <Resultado evaluacion={e} motor={reproduccion} />
              )}
              {url ? (
                <a href={url} rel="noopener noreferrer" target="_blank">
                  {c.id} · Ver en{" "}
                  {c.plataforma === "secop_i" ? "SECOP I" : "SECOP II"} ↗
                </a>
              ) : (
                <small>{c.id}</small>
              )}
            </li>
          );
        })}
      </ul>
      {limite < visibles.length && (
        <button type="button" onClick={() => ampliar(limite + 20)}>
          Mostrar más
        </button>
      )}
    </>
  );
}
