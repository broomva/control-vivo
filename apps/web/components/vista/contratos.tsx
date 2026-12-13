"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RutasControl } from "@/components/rutas-control";
import { enlacePublico } from "@/lib/atlas/sismo";
import { formatearCop } from "@/lib/formato";

type Fila = {
  id: string;
  url: string;
  entidad: string;
  municipio: string;
  proveedor: string | null;
  firmadoEn: string;
  valor: string;
  facturado?: string | null;
  pagado?: string | null;
  objeto: string | null;
  alertas?: { clave: string; codigo: string; hecho: string }[];
  facturas?: {
    estado?: string;
    valorTotalCop: string | null;
    pagoConfirmado: boolean | null;
  }[];
};
const normalizar = (texto: string) =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const monto = (valor?: string | null) =>
  valor ? formatearCop(valor) : "Sin reporte";
const tamano = 20;

export function Contratos({
  filas,
  inicial,
}: {
  filas: Fila[];
  inicial: string;
}) {
  const [consulta, buscar] = useState(inicial);
  const [limite, ampliar] = useState(tamano);
  // Los enlaces y Atrás/Adelante pueden cambiar la URL sin desmontar la lista.
  const consultaUrl = useSearchParams()?.get("q") ?? "";
  useEffect(() => {
    // Next actualiza el hook en una transición. Si ya se escribió otra
    // letra, esa transición anterior no debe sobrescribir la entrada.
    if (
      consultaUrl !==
      (new URLSearchParams(window.location.search).get("q") ?? "")
    )
      return;
    buscar(consultaUrl);
    ampliar(tamano);
  }, [consultaUrl]);

  const clave = normalizar(consulta);
  const resultados = clave
    ? filas.filter((f) =>
        normalizar(
          [f.proveedor, f.entidad, f.municipio, f.id].join(" "),
        ).includes(clave),
      )
    : filas;
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h2 aria-live="polite" className="text-xl font-semibold tracking-tight">
          {resultados.length}{" "}
          {resultados.length === 1 ? "contrato" : "contratos"}
        </h2>
        <input
          className="w-full rounded-lg border border-linea bg-superficie px-4 py-2 text-sm sm:max-w-md"
          type="search"
          aria-label="Buscar contratos"
          placeholder="Proveedor, entidad, municipio o contrato"
          value={consulta}
          onChange={(e) => {
            const texto = e.currentTarget.value;
            buscar(texto);
            ampliar(tamano);
            const url = new URL(window.location.href);
            if (texto) url.searchParams.set("q", texto);
            else url.searchParams.delete("q");
            window.history.replaceState(null, "", url);
          }}
        />
      </header>
      {!resultados.length && (
        <p>No hay coincidencias. Prueba con otro nombre o municipio.</p>
      )}
      <ul className="divide-y divide-linea border-y border-linea">
        {resultados.slice(0, limite).map((f) => {
          const url = enlacePublico(f.url);
          return (
            <li
              key={f.id}
              className="grid gap-4 py-5 lg:grid-cols-[1.25fr_1fr] lg:gap-10"
            >
              <div className="min-w-0">
                <h3 className="font-semibold wrap-anywhere">
                  {f.proveedor ?? "Sin nombre publicado"}
                </h3>
                <p className="mt-1 text-sm text-tinta-suave">
                  {f.entidad} · {f.municipio}
                </p>
                <p className="mt-1 text-xs text-tinta-suave">
                  {f.firmadoEn} ·{" "}
                  {url ? (
                    <a
                      className="underline underline-offset-2"
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {f.id} en SECOP ↗
                    </a>
                  ) : (
                    f.id
                  )}
                </p>
                {f.alertas?.length ? (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer">
                      Alertas de la simulación ({f.alertas.length})
                    </summary>
                    <ul>
                      {f.alertas.map((a) => (
                        <li key={a.clave} className="my-2">
                          <p>{a.hecho}</p>
                          <RutasControl {...a} contrato={f} />
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {f.objeto && (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer">
                      Objeto del contrato
                    </summary>
                    <p className="mt-2 wrap-anywhere text-tinta-suave">
                      {f.objeto}
                    </p>
                  </details>
                )}
                {f.facturas?.length ? (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer">
                      Facturas en SECOP ({f.facturas.length})
                    </summary>
                    <ul className="mt-2 space-y-1">
                      {f.facturas.map((factura, i) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: el corte fijo conserva filas repetidas sin número de factura.
                        <li key={i}>
                          {monto(factura.valorTotalCop)} ·{" "}
                          {factura.estado ?? "Sin estado"}
                          {factura.pagoConfirmado
                            ? " · Pago confirmado en SECOP"
                            : ""}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-tinta-suave">
                      El CUFE no se verificó ante la DIAN. Estas filas pueden
                      corresponder a los mismos pagos.
                    </p>
                  </details>
                ) : null}
              </div>
              <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm lg:grid lg:grid-cols-3 lg:text-right">
                {(
                  [
                    ["Contratado", f.valor],
                    ["Facturado", f.facturado],
                    ["Pagado", f.pagado],
                  ] as const
                ).map(([titulo, valor]) => (
                  <div key={titulo}>
                    <dt className="text-xs text-tinta-suave">{titulo}</dt>
                    <dd className="cifra mt-1 font-medium">{monto(valor)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>
      {limite < resultados.length && (
        <button
          type="button"
          onClick={() => ampliar(limite + tamano)}
          className="self-center rounded-full border border-linea px-5 py-2"
        >
          Mostrar más contratos
        </button>
      )}
    </section>
  );
}
