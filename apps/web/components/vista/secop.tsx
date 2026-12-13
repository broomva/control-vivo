import { Ciudadana } from "@/components/atlas/ciudadana";
import { GrafoSecop } from "@/components/grafo/publico";
import { fuenteCorte, nombresPublicos } from "@/components/mesa/corte";
import { recorrido } from "@/components/mesa/recorrido";
import { instantanea } from "@/lib/atlas/instantanea";
import facturas from "@/public/datos/sismo/facturas.json";
import { Contratos } from "./contratos";
import { DescargaOcds } from "./vista";

export async function VistaSecop({
  searchParams,
}: {
  searchParams?: PageProps<"/vista">["searchParams"];
} = {}) {
  const { q, entidad } = (await searchParams) ?? {};
  const consulta = (Array.isArray(q) ? q[0] : q) ?? "";
  const corte = await instantanea();
  if (!corte)
    return <Ciudadana>El corte de SECOP aún no está disponible.</Ciudadana>;
  const datos = nombresPublicos(corte);
  const { meta, contratos } = datos;
  const porContrato = Map.groupBy(
    facturas.fuente.corteDatos === meta.corteDatos ? facturas.registros : [],
    (f) => f.id,
  );

  const cabecera = (
    <header className="mv-cabecera">
      <div>
        <p>{fuenteCorte(datos)}</p>
        <h1>Contratos publicados en SECOP</h1>
      </div>
    </header>
  );
  const expedientes = (
    <section id="expedientes" className="flex flex-col gap-5">
      <DescargaOcds />
      <Contratos
        inicial={consulta}
        filas={contratos.map((c) => ({
          id: c.id,
          url: c.url,
          entidad: c.entidad.nombre,
          municipio: c.entidad.municipio,
          proveedor: c.proveedor.nombre || null,
          firmadoEn: c.firmadoEn,
          valor: c.valorCop,
          facturado: c.facturadoCop,
          pagado: c.pagadoCop,
          objeto: c.objeto,
          facturas: porContrato.get(c.id),
        }))}
      />
    </section>
  );
  return (
    <Ciudadana>
      <div id="vista" className="mv">
        {cabecera}
        {consulta && expedientes}
        {
          await recorrido({
            datos,
            grafo: (
              <GrafoSecop
                entidad={typeof entidad === "string" ? entidad : undefined}
              />
            ),
          })
        }
        {!consulta && expedientes}
      </div>
    </Ciudadana>
  );
}
