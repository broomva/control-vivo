import { Ciudadana } from "@/components/atlas/ciudadana";
import { FrescuraCorte } from "@/components/frescura-corte";
import { GrafoSecop } from "@/components/grafo/publico";
import { fuenteCorte, nombresPublicos } from "@/components/mesa/corte";
import { recorrido } from "@/components/mesa/recorrido";
import { instantanea } from "@/lib/atlas/instantanea";
import { leerUltimaSincronizacionPublica } from "@/lib/corte";
import { Contratos } from "./contratos";
import { paginaContratos } from "./pagina";
import { DescargaOcds } from "./vista";

export async function buscarContratos(
  consulta: string,
  desde: number,
  huella?: string,
) {
  "use server";
  if (typeof consulta !== "string" || !Number.isSafeInteger(desde) || desde < 0)
    return null;
  const corte = await instantanea();
  if (!corte) return null;
  return paginaContratos(nombresPublicos(corte), consulta, desde, huella);
}

export async function VistaSecop({
  searchParams,
}: {
  searchParams?: PageProps<"/vista">["searchParams"];
} = {}) {
  const { q, entidad } = (await searchParams) ?? {};
  const consulta = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const [corte, sincronizacion] = await Promise.all([
    instantanea(),
    leerUltimaSincronizacionPublica(),
  ]);
  if (!corte)
    return <Ciudadana>El corte de SECOP aún no está disponible.</Ciudadana>;
  const datos = nombresPublicos(corte);
  const cabecera = (
    <header className="mv-cabecera">
      <div>
        <p>
          <FrescuraCorte
            sincronizadoEn={sincronizacion?.terminadoEn}
            respaldo={fuenteCorte(datos)}
          />
        </p>
        <h1>Contratos publicados en SECOP</h1>
        <p className="mv-intro">
          Consulta quién contrató, con quién y cuánto se ha pagado. La búsqueda
          de «sismo» o «terremoto» en el texto puede incluir contratos ajenos a
          la emergencia.
        </p>
      </div>
    </header>
  );
  const primera = paginaContratos(datos, consulta, 0);
  const expedientes = (
    <section id="expedientes" className="flex flex-col gap-5">
      <DescargaOcds />
      <Contratos
        key={primera.huella}
        inicial={consulta}
        primera={primera}
        cargar={buscarContratos}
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
