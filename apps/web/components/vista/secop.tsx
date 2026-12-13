import Link from "next/link";
import { Ciudadana } from "@/components/atlas/ciudadana";
import { GrafoSecop, recorridoSecop } from "@/components/grafo/publico";
import { nombresPublicos, plataformaCorte } from "@/components/mesa/corte";
import { instantanea } from "@/lib/atlas/instantanea";
import { enlacePublico } from "@/lib/atlas/sismo";
import { Alertas } from "./alertas";
import { Contratos } from "./contratos";
import { paginaContratos } from "./pagina";
import { RecorridoContrato } from "./recorrido-contrato";
import { Concentracion, Resumen } from "./resumen";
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
  const { q, entidad, contrato, relaciones } = (await searchParams) ?? {};
  const contratoElegido = typeof contrato === "string" ? contrato : undefined;
  const entidadElegida = typeof entidad === "string" ? entidad : undefined;
  const consulta = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const corte = await instantanea();
  if (!corte)
    return <Ciudadana>El corte de SECOP aún no está disponible.</Ciudadana>;
  const datos = nombresPublicos(corte);
  const fuente = datos.meta.fuentes.find((f) => f.id === "jbjy-vk9h");
  const enlaceFuente = fuente && enlacePublico(fuente.url);
  const recorrido = recorridoSecop(
    datos.meta.corteDatos,
    contratoElegido,
    entidadElegida,
  );
  const primera = paginaContratos(datos, consulta, 0);
  const expedientes = (
    <section
      id="expedientes"
      className="hoja-elevada flex flex-col gap-4 sm:p-5"
      aria-label="Buscar contratos"
    >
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
      <div id="vista" className="grid min-w-0 gap-12 font-sans sm:gap-14">
        <header className="grid max-w-[46rem] gap-2.5">
          <p className="text-[12px] leading-[1.45] font-medium text-tinta-suave">
            {plataformaCorte(datos)} · Corte{" "}
            <time dateTime={datos.meta.corteDatos} className="font-mono">
              {datos.meta.corteDatos}
            </time>
          </p>
          <h1 className="text-[clamp(36px,4.4vw,60px)] leading-[1.02] font-bold tracking-[-.035em]">
            El gasto de reconstrucción
          </h1>
          <p className="max-w-[65ch] text-[16px] leading-relaxed text-tinta-suave">
            Consulta cuánto se contrató, facturó y pagó. La búsqueda de «sismo»
            o «terremoto» en el texto puede incluir contratos ajenos a la
            emergencia.
          </p>
        </header>
        <nav
          className="-mt-7 -mb-7 flex flex-wrap gap-x-5 text-[14px] font-semibold text-tinta-suave [&>a]:inline-flex [&>a]:min-h-10 [&>a]:items-center [&>a:hover]:text-tinta [&>a:hover]:underline"
          aria-label="Secciones del tablero"
        >
          <a href="#dinero">Balance</a>
          <a href="#concentracion">Entidades y proveedores</a>
          <a href="#revision">Alertas</a>
          <a href="#recorrido">Recorrido</a>
          <a href="#actores">Relaciones</a>
          <a
            href="#expedientes"
            className="text-tinta underline underline-offset-4 sm:ml-auto"
          >
            Buscar contratos
          </a>
        </nav>
        {consulta && expedientes}
        <Resumen contratos={datos.contratos} />
        <Concentracion datos={datos} />
        <Alertas datos={datos.reproduccion} />
        <RecorridoContrato
          datos={recorrido}
          consulta={consulta}
          plataforma={plataformaCorte(datos)}
          corte={datos.meta.corteDatos}
        />
        <section
          id="actores"
          className="grid gap-4"
          aria-labelledby="vc-actores"
        >
          <header className="grid max-w-[45rem] gap-1.5">
            <h2
              id="vc-actores"
              className="text-[28px] leading-[1.08] font-semibold tracking-[-.025em] sm:text-[34px]"
            >
              Relaciones de un contrato
            </h2>
            <p className="text-[15px] leading-relaxed text-tinta-suave">
              Explora las fuentes de recursos, los actores y los pagos
              reportados por contrato.
            </p>
          </header>
          <details
            className="hoja-elevada grafo-ciudadano sm:p-5"
            open={Boolean(entidadElegida) || relaciones === "1"}
          >
            <summary className="min-h-10 cursor-pointer py-2 text-[14px] font-semibold">
              Abrir explorador de relaciones
            </summary>
            <GrafoSecop
              entidad={entidadElegida}
              contrato={recorrido?.caso.id}
              reservaPersonas
            />
          </details>
        </section>
        {!consulta && expedientes}
        <footer className="banda -mx-4 flex flex-wrap justify-between gap-3 px-4 py-4 text-[12px] leading-[1.45] text-tinta-suave sm:-mx-6 sm:px-6 [&_a]:underline [&_a]:underline-offset-3">
          <span>
            {enlaceFuente && fuente ? (
              <a href={enlaceFuente}>{fuente.nombre}</a>
            ) : (
              "SECOP"
            )}{" "}
            · Corte{" "}
            <time dateTime={datos.meta.corteDatos} className="font-mono">
              {datos.meta.corteDatos}
            </time>{" "}
            · COP
          </span>
          <Link href="/atlas?vista=territorio">
            Explorar el territorio en el Atlas →
          </Link>
        </footer>
      </div>
    </Ciudadana>
  );
}
