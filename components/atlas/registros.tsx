"use client";
import { useState } from "react";
import { type ContratoSecop, proveedor } from "@/lib/atlas/sismo";
import { formatearCop as cop } from "@/lib/formato";

export function Registros({
  filas,
  real,
}: {
  filas: ContratoSecop[];
  real: boolean;
}) {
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
        {visibles.slice(0, limite).map((c) => (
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
            <p className="ok">{cop(c.pagadoCop)} pagados</p>
            {c.objeto && c.proveedor.tipo === "juridica" && (
              <details>
                <summary>Objeto del contrato</summary>
                {c.objeto}
              </details>
            )}
            {real && /^https:\/\//.test(c.url) ? (
              <a href={c.url} rel="noopener noreferrer" target="_blank">
                {c.id} · Ver en SECOP II ↗
              </a>
            ) : (
              <small>{real ? c.id : "Contrato ficticio"}</small>
            )}
          </li>
        ))}
      </ul>
      {limite < visibles.length && (
        <button type="button" onClick={() => ampliar(limite + 20)}>
          Mostrar más
        </button>
      )}
    </>
  );
}
