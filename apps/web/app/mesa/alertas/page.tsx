import { ListaDatos } from "@/components/datos";
import { InsigniaNivel } from "@/components/nivel";
import { Refrescar } from "@/components/refrescar";
import { formatearFecha } from "@/lib/formato";
import { leerAlertas } from "@/lib/lecturas";
import { sesionMesa } from "@/lib/mesa";

export default async function Alertas() {
  const sesion = await sesionMesa();
  const { filas: alertas, total } = await leerAlertas(sesion.workspaceId);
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
              ? `; se muestran las ${alertas.length} más recientes.`
              : ", la más reciente primero."}
          </span>
        </div>
        <Refrescar leidoEn={leidoEn} />
      </div>
      {alertas.length === 0 ? (
        <p className="text-tinta-suave">No hay alertas abiertas.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-linea border-y border-linea">
          {alertas.map((alerta) => (
            <li key={alerta.id} className="flex flex-col gap-2 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <InsigniaNivel nivel={alerta.nivel} />
                {alerta.codigo === "AGENTE_MENSAJE" ? (
                  <span className="rounded bg-fondo-tenue px-2 py-0.5 font-mono text-[12px] font-medium text-tinta">
                    Mensaje
                    {typeof alerta.datos?.canal === "string"
                      ? ` · ${alerta.datos.canal}`
                      : ""}
                    {typeof alerta.datos?.direccion === "string"
                      ? ` · ${alerta.datos.direccion}`
                      : ""}
                  </span>
                ) : null}
                <span className="font-mono text-[13px] font-medium">
                  {alerta.codigo}
                </span>
                <span className="font-mono text-[12px] text-tinta-tenue">
                  {formatearFecha(alerta.creadoEn)}
                  {alerta.actionId ? ` · ${alerta.actionId}` : ""}
                </span>
              </div>
              <p className="text-[16px]">{alerta.mensaje}</p>
              <ListaDatos datos={alerta.datos} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
