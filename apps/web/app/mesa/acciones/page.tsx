import { leerTablero, seleccionarVerificador } from "@control-vivo/kernel";
import { ACCIONES } from "@control-vivo/ontology";
import type { Metadata } from "next";
import Link from "next/link";
import { Ejecutor } from "@/components/ejecutor";
import { Etiqueta } from "@/components/nivel";
import { CuadreCompacto } from "@/components/tablero";
import {
  accionesParaRol,
  agruparPorPieza,
  vistaDeAccion,
} from "@/lib/acciones";
import { leerOpciones } from "@/lib/lecturas";
import { sesionMesa } from "@/lib/mesa";

export const metadata: Metadata = {
  title: "Acciones · Mesa de Control · Control Vivo",
};

export default async function Acciones() {
  const sesion = await sesionMesa();
  const grupos = agruparPorPieza(
    accionesParaRol(ACCIONES, sesion.usuario.rol).map(vistaDeAccion),
  );
  const [tablero, opciones] = await Promise.all([
    leerTablero(sesion.workspaceId),
    grupos.length ? leerOpciones(sesion.workspaceId) : null,
  ]);
  return (
    <main className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <section className="flex flex-col gap-6">
        <h1 className="text-3xl font-semibold tracking-tight">Acciones</h1>
        {opciones ? (
          <>
            <p className="max-w-2xl text-[15px] text-tinta-suave">
              <strong>Simular</strong> aplica las reglas sin guardar cambios.{" "}
              <strong>Confirmar</strong> ejecuta la acción y registra la
              decisión en la espina.
            </p>
            <div>
              <Etiqueta>
                {seleccionarVerificador().origen === "croma"
                  ? "RUES y DIAN vía Croma · personas jurídicas"
                  : "RUES y DIAN · Simulado"}
              </Etiqueta>
            </div>
            <Ejecutor
              grupos={grupos}
              opciones={opciones}
              ambito={{
                workspaceId: sesion.workspaceId,
                usuarioId: sesion.usuario.id,
              }}
            />
          </>
        ) : (
          <div className="flex max-w-xl flex-col gap-3">
            <p>
              Tu cuenta es de solo lectura. Puedes consultar el cuadre y revisar
              las decisiones de la Mesa.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/mesa/alertas"
                className="inline-flex min-h-11 items-center rounded-full bg-tinta px-4 text-sm font-medium text-fondo"
              >
                Ver alertas
              </Link>
              <Link
                href="/mesa/espina"
                className="inline-flex min-h-11 items-center rounded-full border border-linea px-4 text-sm font-medium"
              >
                Ver espina de eventos
              </Link>
            </div>
          </div>
        )}
      </section>
      <aside className="flex flex-col gap-3 lg:border-l lg:border-linea lg:pl-8">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-tinta-suave">
          Cuadre en vivo
        </h2>
        {tablero ? <CuadreCompacto tablero={tablero} /> : null}
      </aside>
    </main>
  );
}
