"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";
import { RutasControl } from "@/components/rutas-control";
import { enlacePublico } from "@/lib/atlas/sismo";
import { formatearCop } from "@/lib/formato";

import type { paginaContratos } from "./pagina";

type Pagina = ReturnType<typeof paginaContratos>;

export function integrarPagina(previa: Pagina, datos: Pagina, desde: number) {
  if (!desde || datos.reiniciada) return datos;
  return {
    ...datos,
    agotada: datos.filas.length === 0,
    filas: [...previa.filas.slice(0, desde), ...datos.filas],
  };
}
const monto = (valor?: string | null) =>
  valor ? formatearCop(valor) : "Sin reporte";
export function Contratos({
  primera,
  inicial,
  cargar,
}: {
  primera: Pagina;
  inicial: string;
  cargar: (
    consulta: string,
    desde: number,
    huella?: string,
  ) => Promise<Pagina | null>;
}) {
  const [consulta, buscar] = useState(inicial);
  const [pagina, guardar] = useState<Pagina & { agotada?: boolean }>(primera);
  const [continuacion, continuar] = useState<{
    desde: number;
    huella: string;
  }>();
  const desde = continuacion?.desde ?? 0;
  const [pendiente, esperar] = useState(false);
  const [error, fallo] = useState(false);
  const [intento, reintentar] = useState(0);
  const [huellaInicial, fijarHuella] = useState(primera.huella);
  if (huellaInicial !== primera.huella) {
    fijarHuella(primera.huella);
    guardar(primera);
    continuar(undefined);
    fallo(false);
    esperar(consulta !== inicial);
    if (consulta !== inicial) reintentar((n) => n + 1);
  }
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
    buscar((actual) => (actual === consultaUrl ? actual : consultaUrl.trim()));
    continuar(undefined);
  }, [consultaUrl]);

  const primeraActual = useEffectEvent(() => primera);
  const cargarPagina = useEffectEvent(cargar);
  useEffect(() => {
    fallo(false);
    if (!desde && consulta === inicial) {
      guardar(primeraActual());
      esperar(false);
      return;
    }
    let vigente = true;
    esperar(true);
    const reloj = setTimeout(
      async () => {
        try {
          const datos = await cargarPagina(
            consulta,
            desde,
            continuacion?.huella,
          );
          if (!vigente) return;
          if (!datos) throw Error();
          guardar((previa) => integrarPagina(previa, datos, desde));
        } catch {
          if (vigente) fallo(true);
        } finally {
          if (vigente) esperar(false);
        }
      },
      desde || intento ? 0 : 220,
    );
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [consulta, continuacion?.huella, desde, inicial, intento]);
  const { total, filas, agotada } = pagina;
  const ocultarLista = !desde && (pendiente || error);
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h2 aria-live="polite" className="text-xl font-semibold tracking-tight">
          {pendiente && !desde ? (
            "Buscando contratos…"
          ) : error && !desde ? (
            "Consulta no disponible"
          ) : (
            <>
              {total} {total === 1 ? "contrato" : "contratos"}
            </>
          )}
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
            reintentar(0);
            continuar(undefined);
            const url = new URL(window.location.href);
            if (texto) url.searchParams.set("q", texto);
            else url.searchParams.delete("q");
            window.history.replaceState(null, "", url);
          }}
        />
      </header>
      {pagina.reiniciada && !ocultarLista && (
        <output>
          Datos actualizados. La lista volvió al inicio. Actualiza la página
          para ver el nuevo corte en todo el tablero.
        </output>
      )}
      {error && !desde && (
        <button
          className="min-h-11 self-start rounded-full border border-linea px-5 py-2"
          type="button"
          onClick={() => reintentar(intento + 1)}
        >
          Reintentar
        </button>
      )}
      {!pendiente && !error && !total && (
        <p>No hay coincidencias. Prueba con otro nombre o municipio.</p>
      )}
      <ul className="divide-y divide-linea border-y border-linea">
        {(ocultarLista ? [] : filas).map((f) => {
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
                  <time dateTime={f.firmadoEn} className="font-mono">
                    {f.firmadoEn}
                  </time>{" "}
                  ·{" "}
                  {url ? (
                    <a
                      className="font-mono underline underline-offset-2"
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {f.id} en SECOP ↗
                    </a>
                  ) : (
                    <span className="font-mono">{f.id}</span>
                  )}
                </p>
                <a
                  href={`/vista?contrato=${encodeURIComponent(f.id)}${consulta ? `&q=${encodeURIComponent(consulta)}` : ""}#recorrido`}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-tinta-suave underline underline-offset-3"
                  aria-label={`Ver recorrido del contrato ${f.id}`}
                >
                  Ver recorrido
                </a>
                {f.alertas?.length ? (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer">
                      Alertas de la simulación ({f.alertas.length})
                    </summary>
                    <ul>
                      {f.alertas.map((a) => (
                        <li key={a.clave} className="my-2">
                          <p>{a.hecho}</p>
                          <RutasControl {...a} contrato={f} reproduccion />
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {f.facturas?.length ? (
                  <details className="mt-2 text-sm">
                    <summary className="min-h-11 cursor-pointer py-3">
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
      {error && desde > 0 && (
        <p role="alert" className="text-center">
          No se pudieron cargar más contratos.
        </p>
      )}
      {!ocultarLista &&
        !agotada &&
        filas.length > 0 &&
        filas.length < total && (
          <button
            type="button"
            disabled={pendiente}
            onClick={() =>
              error
                ? reintentar(intento + 1)
                : continuar({ desde: filas.length, huella: pagina.huella })
            }
            className="min-h-11 self-center rounded-full border border-linea px-5 py-2"
          >
            {error
              ? "Reintentar"
              : pendiente
                ? "Cargando contratos…"
                : "Mostrar más contratos"}
          </button>
        )}
    </section>
  );
}
