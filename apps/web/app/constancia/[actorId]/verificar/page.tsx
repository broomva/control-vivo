import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  type ResultadoVerificacion,
  verificarConstancia,
} from "@/lib/constancia";
import { sesionActual } from "@/lib/sesion";

export const metadata: Metadata = {
  title: "Verificar un código · Control Vivo",
};

const RESPUESTAS: Record<
  ResultadoVerificacion,
  { titulo: string; texto: string; clase: string; glifo: string }
> = {
  vigente: {
    titulo: "Vigente",
    texto:
      "El código coincide con la constancia de aporte que existe hoy: mismos compromisos, montos, fechas y soportes.",
    clase: "bg-ok-tenue text-ok",
    glifo: "✓",
  },
  desactualizada: {
    titulo: "Desactualizada",
    texto:
      "El código tiene la forma correcta, pero no coincide con ninguna constancia que exista hoy para este aportante. No acredita nada.",
    clase: "bg-revision-tenue text-revision",
    glifo: "!",
  },
  desconocida: {
    titulo: "Desconocida",
    texto:
      "Eso no tiene la forma de un código de verificación de esta plataforma.",
    clase: "bg-bloqueo-tenue text-bloqueo",
    glifo: "✕",
  },
};

export default async function VerificarConstancia({
  params,
  searchParams,
}: PageProps<"/constancia/[actorId]/verificar">) {
  await connection();
  const { actorId } = await params;
  const { codigo } = await searchParams;
  const buscado = typeof codigo === "string" ? codigo : "";
  const sesion = await sesionActual();
  if (!sesion) notFound();
  const verificacion = await verificarConstancia(
    sesion.workspaceId,
    actorId,
    buscado,
  );
  if (!verificacion) {
    notFound();
  }
  const respuesta = RESPUESTAS[verificacion.resultado];
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Link
        href={
          verificacion.codigoVigente
            ? `/constancia/${actorId}`
            : `/constancia/${actorId}/seguimiento`
        }
        className="text-[14px] font-medium text-tinta-suave hover:text-tinta"
      >
        {verificacion.codigoVigente
          ? "← Constancia de aporte"
          : "← Seguimiento del aporte"}
      </Link>
      <section className="flex flex-col gap-5 rounded-hoja border border-linea bg-superficie px-6 py-8 sm:px-10">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold uppercase tracking-[0.16em] text-tinta-suave">
            Verificación de un código
          </span>
          <h1 className="text-[24px] font-bold tracking-tight">
            {verificacion.actor}
          </h1>
        </div>
        <div
          className={`flex items-start gap-3 rounded-ficha px-4 py-4 ${respuesta.clase}`}
        >
          <span aria-hidden className="font-mono text-[22px] font-bold">
            {respuesta.glifo}
          </span>
          <div className="flex flex-col gap-1">
            <span className="text-[18px] font-bold">{respuesta.titulo}</span>
            <span className="text-[14px] text-tinta">{respuesta.texto}</span>
          </div>
        </div>
        <dl className="grid gap-3 text-[14px] sm:grid-cols-2">
          <div className="flex flex-col gap-0.5">
            <dt className="text-[12px] text-tinta-suave">Código consultado</dt>
            <dd className="font-mono">{buscado || "ninguno"}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-[12px] text-tinta-suave">Código vigente hoy</dt>
            <dd className="font-mono">
              {verificacion.numeroVigente && verificacion.codigoVigente
                ? `Nº ${verificacion.numeroVigente} · ${verificacion.codigoVigente}`
                : "Ninguno: sin compromiso vigente"}
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
