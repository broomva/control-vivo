import { Ciudadana } from "@/components/atlas/ciudadana";
import { FrescuraCorte } from "@/components/frescura-corte";
import { instantanea } from "@/lib/atlas/instantanea";
import { explicacionDeAlerta } from "@/lib/atlas/reproduccion";
import { leerUltimaSincronizacionPublica } from "@/lib/corte";
import { formatearCop } from "@/lib/formato";
import facturas from "@/public/datos/sismo/facturas.json";
import { Contratos } from "./contratos";
import { DescargaOcds } from "./vista";

export async function VistaSecop({
  searchParams,
}: {
  searchParams?: PageProps<"/vista">["searchParams"];
} = {}) {
  const q = (await searchParams)?.q;
  const consulta = (Array.isArray(q) ? q[0] : q) ?? "";
  const [datos, sincronizacion] = await Promise.all([
    instantanea(),
    leerUltimaSincronizacionPublica(),
  ]);
  if (!datos)
    return <Ciudadana>El corte de SECOP aún no está disponible.</Ciudadana>;
  const { meta, contratos } = datos;
  const motor = datos.reproduccion;
  const alertas = new Map(
    motor?.contratos.map((e) => [
      e.id,
      e.alertas.map((codigo, indice) => ({
        clave: `${codigo}-${indice}`,
        codigo,
        hecho: `En la simulación: ${explicacionDeAlerta(codigo, motor)}`,
      })),
    ]),
  );
  const porContrato = Map.groupBy(
    facturas.fuente.corteDatos === meta.corteDatos ? facturas.registros : [],
    (f) => f.id,
  );

  const { valorCop, facturadoCop, pagadoCop } = meta.totales;
  return (
    <Ciudadana>
      <section id="vista" className="flex flex-col gap-5">
        <div>
          <p className="text-sm text-tinta-suave">
            <FrescuraCorte
              sincronizadoEn={sincronizacion?.terminadoEn}
              respaldo={`SECOP II · Corte del ${meta.corteDatos}`}
            />
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Contratos publicados en SECOP
          </h1>
          <p className="mt-3 text-tinta-suave">
            Consulta quién contrató, con quién y cuánto se ha pagado. La
            búsqueda de «sismo» o «terremoto» en el texto puede incluir
            contratos ajenos a la emergencia.
          </p>
        </div>
        <p className="text-sm font-semibold">
          Totales del corte completo · {meta.totales.contratos} contratos
        </p>
        <dl className="grid gap-4 border-y border-linea py-5 md:grid-cols-3">
          {(
            [
              ["Contratado", valorCop],
              ["Facturado", facturadoCop],
              ["Pagado", pagadoCop],
            ] as const
          ).map(([titulo, monto]) => (
            <div key={titulo}>
              <dt className="text-sm text-tinta-suave">{titulo}</dt>
              <dd className="cifra mt-1 text-2xl font-semibold tracking-tight lg:text-3xl">
                {formatearCop(monto)}
              </dd>
            </div>
          ))}
        </dl>
        <DescargaOcds />
      </section>
      <Contratos
        inicial={consulta}
        filas={contratos.map((c) => ({
          id: c.id,
          url: c.url,
          entidad: c.entidad.nombre,
          municipio: c.entidad.municipio,
          proveedor: c.proveedor.nombre,
          firmadoEn: c.firmadoEn,
          valor: c.valorCop,
          facturado: c.facturadoCop,
          pagado: c.pagadoCop,
          objeto: c.objeto,
          alertas: alertas.get(c.id),
          facturas: porContrato.get(c.id),
        }))}
      />
    </Ciudadana>
  );
}
