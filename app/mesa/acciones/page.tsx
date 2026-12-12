import { leerTablero, seleccionarVerificador } from "@control-vivo/kernel";
import { ACCIONES } from "@control-vivo/ontology";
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

export default async function Acciones() {
  const sesion = await sesionMesa();
  const [tablero, opciones] = await Promise.all([
    leerTablero(sesion.workspaceId),
    leerOpciones(sesion.workspaceId),
  ]);
  const grupos = agruparPorPieza(
    accionesParaRol(ACCIONES, sesion.usuario.rol).map(vistaDeAccion),
  );
  return (
    <main className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <section className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Acciones</h1>
          <p className="max-w-2xl text-[15px] text-tinta-suave">
            Toda escritura pasa por las mismas reglas. <strong>Simular</strong>{" "}
            corre la regla completa y no guarda nada; <strong>Confirmar</strong>{" "}
            la ejecuta y deja un evento en la espina. Las reglas deciden antes
            de que el dinero se mueva.
          </p>
          <div>
            <Etiqueta>
              {seleccionarVerificador().origen === "croma"
                ? "RUES y DIAN vía Croma · personas jurídicas"
                : "RUES y DIAN · Simulado"}
            </Etiqueta>
          </div>
        </div>
        <Ejecutor
          grupos={grupos}
          opciones={opciones}
          ambito={{
            workspaceId: sesion.workspaceId,
            usuarioId: sesion.usuario.id,
          }}
        />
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
