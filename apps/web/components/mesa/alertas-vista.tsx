"use client";

import type { AlertaPriorizada } from "@control-vivo/kernel";
import { useEffect, useState } from "react";
import { InsigniaNivel } from "@/components/nivel";
import { RutasControl } from "@/components/rutas-control";
import { type ContratoSecop, enlacePublico } from "@/lib/atlas/sismo";
import { datosParaCaso } from "@/lib/casos-control";
import { formatearCop, formatearFecha } from "@/lib/formato";
import type { AlertaFila } from "@/lib/lecturas";
import {
  type ContratoSolicitud,
  textoSinDocumentos,
} from "@/lib/rutas-control";
import { nombreVisible } from "./indicadores";

// La inscripción se reconstruye con el corte. Un dato ausente en ese corte
// no permite afirmar que la empresa omitió declararlo o carece de experiencia.
export const MOTIVOS_REPRODUCCION = new Map([
  [
    "PROVEEDOR_ACTIVIDAD_AJENA",
    "La regla no encontró afinidad entre la actividad registrada y el rubro estimado.",
  ],
  [
    "PROVEEDOR_EN_REVISION",
    "El motor apartó el cupo mientras se verifica el registro del proveedor.",
  ],
  [
    "PROVEEDOR_SOBRE_MAXIMO",
    "La asignación superaría el tope acumulado por proveedor de la simulación.",
  ],
  [
    "SIN_BENEFICIARIOS_FINALES",
    "El corte público no identifica a los beneficiarios finales.",
  ],
  [
    "SIN_EXPERIENCIA",
    "En el corte no hay contratos anteriores de este proveedor al momento de su inscripción.",
  ],
  [
    "EMPRESA_RECIENTE",
    "La matrícula usada en la simulación tenía menos de un año al ejecutar el control.",
  ],
]);

export type OrdenAlertasMesa = "origen" | "prioridad";

export interface SolicitudDeMesaProps {
  codigo: string;
  hecho: string;
  datos?: Record<string, unknown>;
  reproduccion?: boolean;
  contrato?: ContratoSolicitud;
}

function formatearPuntaje(puntaje: number): string {
  return puntaje.toLocaleString("es-CO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
}

function Fila({
  alerta,
  contrato,
  reproduccion,
  priorizada,
  mostrarPuntaje,
  solicitud,
}: {
  alerta: AlertaFila;
  contrato?: ContratoSecop;
  reproduccion: boolean;
  priorizada?: AlertaPriorizada;
  mostrarPuntaje: boolean;
  solicitud?: SolicitudDeMesaProps;
}) {
  const url = contrato && enlacePublico(contrato.url);
  const motivo = reproduccion
    ? (MOTIVOS_REPRODUCCION.get(alerta.codigo) ?? alerta.mensaje)
    : alerta.mensaje;
  const nombreProveedor = contrato
    ? nombreVisible(contrato.proveedor.nombre ?? "") ||
      "Proveedor sin nombre publicado"
    : priorizada?.proveedorNombre
      ? nombreVisible(priorizada.proveedorNombre)
      : null;
  const mostrarExplicacion =
    Boolean(priorizada?.explicacion) &&
    (mostrarPuntaje ||
      (priorizada?.partes.porRegla.resueltas ?? 0) > 0 ||
      (priorizada?.partes.porProveedor?.resueltas ?? 0) > 0);
  const solicitudResuelta: SolicitudDeMesaProps = solicitud ?? {
    codigo: alerta.codigo,
    datos: datosParaCaso(alerta.datos),
    reproduccion,
    hecho: `${reproduccion ? "En la simulación" : "Registro de la Mesa"}: ${textoSinDocumentos(motivo, contrato)}`,
    contrato: contrato && {
      id: contrato.id,
      entidad: contrato.entidad.nombre,
      url: enlacePublico(contrato.url),
    },
  };

  return (
    <li className="grid min-w-0 gap-2 py-5 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-6">
      <div className="grid min-w-0 gap-2 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <InsigniaNivel nivel={alerta.nivel} />
          {mostrarPuntaje && priorizada && (
            <span className="inline-flex h-7 items-center rounded-md border border-linea bg-tenue px-2.5 font-mono text-xs font-semibold text-tinta">
              Puntaje {formatearPuntaje(priorizada.puntaje)}
            </span>
          )}
          <time
            dateTime={alerta.creadoEn}
            className="font-mono text-xs text-tinta-suave"
          >
            {formatearFecha(alerta.creadoEn)}
          </time>
        </div>
        {nombreProveedor && (
          <h3 className="text-base font-semibold leading-tight">
            {nombreProveedor}
          </h3>
        )}
        <p className="text-[15px]">{textoSinDocumentos(motivo, contrato)}</p>
        {mostrarExplicacion && priorizada && (
          <p className="text-[13px] font-medium text-tinta-suave">
            {priorizada.explicacion}
          </p>
        )}
        <RutasControl {...solicitudResuelta} />
        {contrato ? (
          <p className="text-[13px] text-tinta-suave">
            {nombreVisible(contrato.entidad.nombre) ||
              "Entidad sin nombre publicado"}{" "}
            · {formatearCop(contrato.valorCop)}
          </p>
        ) : (
          priorizada?.montoCop &&
          priorizada.montoCop !== "0" && (
            <p className="text-[13px] text-tinta-suave">
              Monto en juego: {formatearCop(priorizada.montoCop)}
            </p>
          )
        )}
      </div>
      {contrato && url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 w-fit flex-wrap items-center gap-x-2 rounded-full border border-linea px-4 text-[13px] font-medium hover:bg-tenue"
        >
          Expediente <span className="font-mono text-xs">{contrato.id}</span>
          <span aria-hidden="true">↗</span>
        </a>
      )}
    </li>
  );
}

export function AlertasInteractivas({
  alertas,
  priorizadasIniciales,
  expedientesPorAlerta,
  solicitudesPorAlerta,
  contratos,
  ordenInicial = "origen",
}: {
  alertas: AlertaFila[];
  priorizadasIniciales?: AlertaPriorizada[];
  expedientesPorAlerta: Record<string, string>;
  solicitudesPorAlerta: Record<string, SolicitudDeMesaProps>;
  contratos: ContratoSecop[];
  ordenInicial?: OrdenAlertasMesa;
}) {
  const [orden, setOrden] = useState<OrdenAlertasMesa>(ordenInicial);
  const [priorizadas, setPriorizadas] = useState<
    AlertaPriorizada[] | undefined
  >(priorizadasIniciales);
  const [cargandoPrioridad, setCargandoPrioridad] = useState(false);

  useEffect(() => {
    if (orden !== "prioridad" || priorizadas !== undefined) return;
    let cancelado = false;
    setCargandoPrioridad(true);
    fetch("/api/lecturas/prioridad?limite=200", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((datos: { alertas?: AlertaPriorizada[] } | null) => {
        if (!cancelado && datos?.alertas) {
          setPriorizadas(datos.alertas);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelado) setCargandoPrioridad(false);
      });
    return () => {
      cancelado = true;
    };
  }, [orden, priorizadas]);

  const porId = new Map(contratos.map((c) => [c.id, c]));
  const priorizadaPorId = new Map((priorizadas ?? []).map((p) => [p.id, p]));
  const alertaPorId = new Map(alertas.map((a) => [a.id, a]));

  const grupos = Map.groupBy<string, AlertaFila>(alertas, (a) => {
    if (a.actionId === "proveedor.inscribir") return "registro";
    if (a.actionId?.startsWith("agente.")) return "agente";
    return "motor";
  });
  const secciones = [
    {
      id: "motor",
      nombre: "Motor de reglas",
      texto:
        "Controles sobre las operaciones. Un contrato puede generar varias alertas.",
    },
    {
      id: "registro",
      nombre: "Registro del proveedor",
      texto:
        "La inscripción se revisa una vez por proveedor. El enlace abre el primer contrato que motivó el registro.",
    },
    {
      id: "agente",
      nombre: "Agente",
      texto: "Notas y avisos del agente de la Mesa.",
    },
  ].filter((s) => grupos.has(s.id));

  const listaPriorizada: AlertaPriorizada[] = priorizadas ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset
          aria-label="Orden de las alertas"
          className="inline-flex flex-wrap gap-2 border-0 p-0"
        >
          <button
            type="button"
            aria-pressed={orden === "prioridad"}
            onClick={() => setOrden("prioridad")}
            className={
              orden === "prioridad"
                ? "inline-flex min-h-11 items-center rounded-full border border-tinta bg-tinta px-4 text-sm font-medium text-fondo"
                : "inline-flex min-h-11 items-center rounded-full border border-linea px-4 text-sm font-medium hover:bg-tenue"
            }
          >
            Prioridad aprendida
          </button>
          <button
            type="button"
            aria-pressed={orden === "origen"}
            onClick={() => setOrden("origen")}
            className={
              orden === "origen"
                ? "inline-flex min-h-11 items-center rounded-full border border-tinta bg-tinta px-4 text-sm font-medium text-fondo"
                : "inline-flex min-h-11 items-center rounded-full border border-linea px-4 text-sm font-medium hover:bg-tenue"
            }
          >
            Por origen
          </button>
        </fieldset>
        {orden === "origen" && (
          <nav
            aria-label="Origen de las alertas"
            className="flex flex-wrap gap-2"
          >
            {secciones.map(({ id, nombre }) => (
              <a
                key={id}
                href={`#${id}`}
                className="inline-flex min-h-11 items-center gap-3 rounded-full border border-linea px-4 text-sm font-medium hover:bg-tenue"
              >
                {nombre}{" "}
                <span className="cifra font-semibold">
                  {grupos.get(id)?.length}
                </span>
              </a>
            ))}
          </nav>
        )}
      </div>

      {orden === "prioridad" ? (
        <section
          id="prioridad"
          aria-labelledby="titulo-prioridad"
          className="scroll-mt-5"
        >
          <h2
            id="titulo-prioridad"
            className="text-2xl font-semibold tracking-tight"
          >
            Prioridad aprendida
          </h2>
          <p className="mt-1 mb-4 text-sm text-tinta-suave">
            Orden determinista según la severidad base, las confirmaciones y
            descartes previos de esta Mesa y el monto en juego.
          </p>
          {cargandoPrioridad ? (
            <p className="text-sm text-tinta-suave">
              Calculando prioridad aprendida...
            </p>
          ) : listaPriorizada.length === 0 ? (
            <p className="text-sm text-tinta-suave">
              No hay alertas operativas para ordenar.
            </p>
          ) : (
            <ul className="divide-y divide-linea border-y border-linea">
              {listaPriorizada.map((priorizada) => {
                const alerta = alertaPorId.get(priorizada.id) ?? {
                  ...priorizada,
                  datos: priorizada.datos ?? {},
                };
                const contratoId = expedientesPorAlerta[priorizada.id];
                return (
                  <Fila
                    key={priorizada.id}
                    alerta={alerta}
                    priorizada={priorizada}
                    mostrarPuntaje={true}
                    reproduccion={contratoId !== undefined}
                    contrato={contratoId ? porId.get(contratoId) : undefined}
                    solicitud={solicitudesPorAlerta[priorizada.id]}
                  />
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        secciones.map(({ id, nombre, texto }) => (
          <section
            key={id}
            id={id}
            aria-labelledby={`titulo-${id}`}
            className="scroll-mt-5"
          >
            <h2
              id={`titulo-${id}`}
              className="text-2xl font-semibold tracking-tight"
            >
              {nombre}
            </h2>
            <p className="mt-1 mb-4 text-sm text-tinta-suave">{texto}</p>
            <ul className="divide-y divide-linea border-y border-linea">
              {grupos.get(id)?.map((alerta) => {
                const contratoId = expedientesPorAlerta[alerta.id];
                return (
                  <Fila
                    key={alerta.id}
                    alerta={alerta}
                    priorizada={priorizadaPorId.get(alerta.id)}
                    mostrarPuntaje={false}
                    reproduccion={contratoId !== undefined}
                    contrato={contratoId ? porId.get(contratoId) : undefined}
                    solicitud={solicitudesPorAlerta[alerta.id]}
                  />
                );
              })}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
