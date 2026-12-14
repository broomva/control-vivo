"use client";
import { useState } from "react";
import {
  prepararCaso,
  REVISION_CASO,
  textoCompletoCaso,
} from "@/lib/casos-control";
import { type ContratoSolicitud, rutasSugeridas } from "@/lib/rutas-control";

export function RutasControl({
  codigo,
  datos,
  reproduccion,
  contrato,
}: {
  codigo: string;
  datos?: Record<string, unknown>;
  reproduccion?: boolean;
  contrato?: ContratoSolicitud;
}) {
  const [abierto, abrir] = useState(false);
  const [estado, informar] = useState("");
  const caso = abierto
    ? prepararCaso({ codigo, datos, reproduccion }, contrato)
    : null;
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
      {caso && (
        <div className="mt-3">
          <p className="mb-3 text-tinta-suave">{REVISION_CASO}</p>
          {caso.borradores.map((borrador) => (
            <label key={borrador.ruta} className="mb-3 block">
              <span className="font-semibold">{borrador.destinatario}</span>
              <textarea
                aria-label={`Borrador para ${borrador.destinatario}`}
                className="w-full rounded-lg border border-linea p-3"
                rows={10}
                readOnly
                value={borrador.texto}
              />
            </label>
          ))}
          <button
            className="underline"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(textoCompletoCaso(caso));
                informar("Borradores copiados.");
              } catch {
                informar("Selecciona el texto de cada borrador para copiarlo.");
              }
            }}
          >
            Copiar borradores
          </button>
          <output className="block">{estado}</output>
        </div>
      )}
    </details>
  );
}
