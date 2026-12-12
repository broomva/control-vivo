import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  type ResultadoVerificacion,
  verificarConstancia,
} from "@/lib/constancia";
import { WORKSPACE_DEMO } from "@/lib/sesion";

export const metadata: Metadata = {
  title: "Verificar constancia · Control Vivo",
};

const RESPUESTAS: Record<
  ResultadoVerificacion,
  { titulo: string; texto: string; clase: string; glifo: string }
> = {
  vigente: {
    titulo: "Vigente",
    texto:
      "El código coincide con lo que la constancia afirma hoy: mismos montos, estados, eventos y verificaciones.",
    clase: "bg-ok-tenue text-ok",
    glifo: "✓",
  },
  desactualizada: {
    titulo: "Desactualizada",
    texto:
      "El código tiene la forma de uno de este aportante, pero no coincide con lo que la constancia afirma hoy: algo cambió después (un monto, un estado o un evento) o la copia fue alterada. No acredita nada; consulte la versión de hoy.",
    clase: "bg-revision-tenue text-revision",
    glifo: "!",
  },
  desconocida: {
    titulo: "Desconocida",
    texto:
      "Ese código no corresponde a ningún evento de este aportante. La copia no corresponde a una constancia emitida por esta plataforma.",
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
  const verificacion = await verificarConstancia(
    WORKSPACE_DEMO,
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
        href={`/constancia/${actorId}`}
        className="text-[14px] font-medium text-tinta-suave hover:text-tinta"
      >
        {verificacion.hayVigente ? "← Constancia vigente" : "← Historial"}
      </Link>
      <section className="flex flex-col gap-5 rounded-hoja border border-linea bg-superficie px-6 py-8 sm:px-10">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold uppercase tracking-[0.16em] text-tinta-suave">
            Verificación de constancia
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
            <dt className="text-[12px] text-tinta-suave">Constancia vigente</dt>
            <dd className="font-mono">
              {verificacion.numeroVigente && verificacion.codigoVigente
                ? `Nº ${verificacion.numeroVigente} · ${verificacion.codigoVigente}`
                : "Ninguna: sin aporte vigente"}
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
