import { leerAlertasPriorizadas } from "@control-vivo/kernel";
import type { Metadata } from "next";
import { AlertasPorOrigen } from "@/components/mesa/alertas";
import { Refrescar } from "@/components/refrescar";
import { expedientesDeAlertas } from "@/lib/alertas-mesa";
import { instantanea } from "@/lib/atlas/instantanea";
import { leerAlertas } from "@/lib/lecturas";
import { sesionMesa } from "@/lib/mesa";

export const metadata: Metadata = {
  title: "Alertas abiertas · Mesa de Control · Control Vivo",
};

export default async function Alertas() {
  const sesion = await sesionMesa();
  const [{ filas: alertas, total }, prioridad, expedientes, corte] =
    await Promise.all([
      leerAlertas(sesion.workspaceId),
      leerAlertasPriorizadas(sesion.workspaceId, { limite: 200 }),
      expedientesDeAlertas(sesion.workspaceId),
      instantanea(),
    ]);
  const leidoEn = new Date().toISOString();
  return (
    <main className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">
            Alertas abiertas
          </h1>
          <span className="text-[14px] text-tinta-suave">
            {total} abiertas
            {total > alertas.length
              ? ` · Se muestran las ${alertas.length} más recientes.`
              : " · Ordenables por prioridad aprendida o por origen."}
          </span>
        </div>
        <Refrescar leidoEn={leidoEn} />
      </div>
      {alertas.length === 0 ? (
        <p className="text-tinta-suave">No hay alertas abiertas.</p>
      ) : (
        <>
          {expedientes.size > 0 && corte && (
            <p className="rounded-lg bg-tenue px-4 py-3 text-sm">
              <strong>Reproducción del motor</strong> · Contratos reales de
              SECOP II al {corte.meta.corteDatos}. Las alertas indican qué
              verificar y los bloqueos corresponden a la simulación.
            </p>
          )}
          <AlertasPorOrigen
            alertas={alertas}
            priorizadas={prioridad.alertas}
            ordenInicial={
              prioridad.totalDesenlaces > 0 ? "prioridad" : "origen"
            }
            expedientes={expedientes}
            contratos={corte?.contratos ?? []}
          />
        </>
      )}
    </main>
  );
}
