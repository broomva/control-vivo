"use client";
import { useState } from "react";
import {
  type ContratoSolicitud,
  redactarSolicitud,
  rutasSugeridas,
} from "@/lib/rutas-control";

export function RutasControl({
  codigo,
  hecho,
  contrato,
}: {
  codigo: string;
  hecho: string;
  contrato?: ContratoSolicitud;
}) {
  const [abierto, abrir] = useState(false);
  const [estado, informar] = useState("");
  const texto = abierto ? redactarSolicitud({ hecho }, contrato) : "";
  return (
    <details className="my-2 text-sm">
      <summary className="cursor-pointer font-semibold">
        Qué se puede hacer
      </summary>
      <p className="my-2">
        Una alerta es un hecho para revisar, no una prueba de irregularidad.
      </p>
      <ul className="space-y-2">
        {rutasSugeridas(codigo).map((r) => (
          <li key={r.id}>
            <strong>{r.entidad}</strong> · {r.uso} {r.base}. {r.quien}.
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="mt-3 rounded-full border border-linea px-4 py-2"
        aria-expanded={abierto}
        onClick={() => {
          abrir(!abierto);
          informar("");
        }}
      >
        {abierto ? "Ocultar solicitud" : "Preparar solicitud"}
      </button>
      {abierto && (
        <div className="mt-3">
          <textarea
            aria-label="Borrador de la solicitud"
            className="w-full rounded-lg border border-linea p-3"
            rows={10}
            readOnly
            value={texto}
          />
          <button
            className="underline"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(texto);
                informar("Solicitud copiada.");
              } catch {
                informar("Selecciona el borrador y cópialo manualmente.");
              }
            }}
          >
            Copiar
          </button>
          <output className="block">{estado}</output>
        </div>
      )}
    </details>
  );
}
