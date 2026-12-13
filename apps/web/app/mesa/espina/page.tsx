import type { Metadata } from "next";
import { InsigniaDecision } from "@/components/nivel";
import { Refrescar } from "@/components/refrescar";
import { formatearFecha } from "@/lib/formato";
import { leerEspina } from "@/lib/lecturas";
import { sesionMesa } from "@/lib/mesa";

export const metadata: Metadata = {
  title: "Espina de eventos · Mesa de Control · Control Vivo",
};

export default async function EspinaPagina() {
  const sesion = await sesionMesa();
  const espina = await leerEspina(sesion.workspaceId);
  const leidoEn = new Date().toISOString();
  return (
    <main className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">
            Espina de eventos
          </h1>
          <span className="text-[14px] text-tinta-suave">
            Cada acción confirmada o bloqueada queda en un registro encadenado.
            Los números de evento se comparten entre espacios, por eso puede
            haber saltos.
          </span>
        </div>
        <Refrescar leidoEn={leidoEn} />
      </div>
      <div
        className={`flex flex-wrap items-center gap-3 rounded-ficha px-4 py-3 ${
          espina.integra ? "bg-ok-tenue text-ok" : "bg-bloqueo text-white"
        }`}
      >
        <span className="text-lg font-semibold">
          {espina.integra
            ? "✓ Cadena íntegra"
            : `✕ Cadena rota en el evento ${espina.rotaEnSeq}`}
        </span>
        <span className="cifra text-[15px]">
          {espina.total} eventos verificados desde el primero
        </span>
      </div>
      {espina.eventos.length === 0 ? (
        <p className="text-tinta-suave">Aún no hay eventos.</p>
      ) : (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[14px] max-lg:block">
            <thead className="text-[12px] uppercase tracking-wide text-tinta-suave max-lg:sr-only">
              <tr className="border-b border-linea">
                <th className="py-2 pr-4 font-semibold">#</th>
                <th className="py-2 pr-4 font-semibold">Hora</th>
                <th className="py-2 pr-4 font-semibold">Acción</th>
                <th className="py-2 pr-4 font-semibold">Quién</th>
                <th className="py-2 pr-4 font-semibold">Rol</th>
                <th className="py-2 pr-4 font-semibold">Decisión</th>
                <th className="py-2 font-semibold">Hash</th>
              </tr>
            </thead>
            <tbody className="max-lg:block">
              {espina.eventos.map((evento) => (
                <tr
                  key={evento.id}
                  className="border-b border-linea max-lg:grid max-lg:grid-cols-[auto_minmax(0,1fr)_auto] max-lg:items-center max-lg:gap-x-3 max-lg:gap-y-2 max-lg:py-4"
                >
                  <td className="cifra text-tinta-suave max-lg:col-start-1 max-lg:row-start-1 lg:py-2 lg:pr-4">
                    <span aria-hidden="true" className="lg:hidden">
                      #
                    </span>
                    {evento.seq}
                  </td>
                  <td className="whitespace-nowrap max-lg:col-span-2 max-lg:row-start-3 max-lg:text-xs max-lg:text-tinta-suave lg:py-2 lg:pr-4">
                    {formatearFecha(evento.creadoEn)}
                  </td>
                  <td className="font-mono text-[13px] max-lg:col-span-3 max-lg:row-start-2 max-lg:wrap-anywhere lg:py-2 lg:pr-4">
                    {evento.actionId}
                  </td>
                  <td className="font-mono text-[13px] max-lg:col-span-3 max-lg:row-start-4 max-lg:wrap-anywhere max-lg:text-xs max-lg:text-tinta-suave lg:py-2 lg:pr-4">
                    <span className="lg:hidden">Autor · </span>
                    {evento.usuarioId}
                  </td>
                  <td className="max-lg:col-start-2 max-lg:row-start-1 max-lg:font-medium max-lg:wrap-anywhere lg:py-2 lg:pr-4">
                    {evento.rol}
                  </td>
                  <td className="max-lg:col-start-3 max-lg:row-start-1 max-lg:justify-self-end lg:py-2 lg:pr-4">
                    <InsigniaDecision decision={evento.decision} />
                  </td>
                  <td className="font-mono text-xs text-tinta-suave max-lg:col-start-3 max-lg:row-start-3 max-lg:justify-self-end lg:py-2">
                    <span className="lg:hidden">Hash </span>
                    {evento.hash.slice(0, 12)}…
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
