import { InsigniaDecision } from "@/components/nivel";
import { Refrescar } from "@/components/refrescar";
import { formatearFecha } from "@/lib/formato";
import { leerEspina } from "@/lib/lecturas";
import { sesionMesa } from "@/lib/mesa";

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
            Cada acción confirmada o bloqueada deja un evento encadenado por
            hash. Ninguna fila se edita ni se borra.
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
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead className="text-[12px] uppercase tracking-wide text-tinta-suave">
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
            <tbody>
              {espina.eventos.map((evento) => (
                <tr key={evento.id} className="border-b border-linea">
                  <td className="cifra py-2 pr-4 text-tinta-suave">
                    {evento.seq}
                  </td>
                  <td className="py-2 pr-4 whitespace-nowrap">
                    {formatearFecha(evento.creadoEn)}
                  </td>
                  <td className="py-2 pr-4 font-mono text-[13px]">
                    {evento.actionId}
                  </td>
                  <td className="py-2 pr-4 font-mono text-[13px]">
                    {evento.usuarioId}
                  </td>
                  <td className="py-2 pr-4">{evento.rol}</td>
                  <td className="py-2 pr-4">
                    <InsigniaDecision decision={evento.decision} />
                  </td>
                  <td className="py-2 font-mono text-[12px] text-tinta-tenue">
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
