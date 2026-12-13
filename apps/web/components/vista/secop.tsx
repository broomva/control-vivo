import Link from "next/link";
import { Ciudadana } from "@/components/atlas/ciudadana";
import { GrafoSecop } from "@/components/grafo/publico";
import { fuenteCorte, nombresPublicos } from "@/components/mesa/corte";
import { instantanea } from "@/lib/atlas/instantanea";
import { enlacePublico } from "@/lib/atlas/sismo";
import { Alertas } from "./alertas";
import { Contratos } from "./contratos";
import { paginaContratos } from "./pagina";
import { Concentracion, Resumen } from "./resumen";
import { DescargaOcds } from "./vista";
import "./secop.css";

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
  const corte = await instantanea();
  if (!corte)
    return <Ciudadana>El corte de SECOP aún no está disponible.</Ciudadana>;
  const datos = nombresPublicos(corte);
  const fuente = datos.meta.fuentes.find((f) => f.id === "jbjy-vk9h");
  const enlaceFuente = fuente && enlacePublico(fuente.url);
  const primera = paginaContratos(datos, consulta, 0);
  const expedientes = (
    <section
      id="expedientes"
      className="vc-panel flex flex-col gap-5"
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
    <Ciudadana clase="vc-ciudadana">
      <div id="vista" className="vc">
        <header className="vc-cabecera">
          <p className="vc-fuente">{fuenteCorte(datos)}</p>
          <h1>El gasto de reconstrucción</h1>
          <p className="vc-intro">
            Consulta cuánto se contrató, facturó y pagó. La búsqueda de «sismo»
            o «terremoto» en el texto puede incluir contratos ajenos a la
            emergencia.
          </p>
        </header>
        <nav className="vc-indice" aria-label="Secciones del tablero">
          <a href="#dinero">Balance</a>
          <a href="#concentracion">Entidades y proveedores</a>
          <a href="#revision">Alertas</a>
          <a href="#actores">Relaciones</a>
          <a href="#expedientes">Buscar contratos</a>
        </nav>
        {consulta && expedientes}
        <Resumen contratos={datos.contratos} />
        <Concentracion datos={datos} />
        <Alertas datos={datos.reproduccion} />
        <section id="actores" className="vc-panel" aria-labelledby="vc-actores">
          <header className="vc-encabezado">
            <h2 id="vc-actores">Relaciones de un contrato</h2>
            <p>
              Explora las fuentes de recursos, los actores y los pagos
              reportados por contrato.
            </p>
          </header>
          <details open={typeof entidad === "string" && Boolean(entidad)}>
            <summary className="vc-abrir-grafo">
              Abrir explorador de relaciones
            </summary>
            <GrafoSecop
              entidad={typeof entidad === "string" ? entidad : undefined}
              reservaPersonas
            />
          </details>
        </section>
        {!consulta && expedientes}
        <footer className="vc-pie">
          <span>
            {enlaceFuente && fuente ? (
              <a href={enlaceFuente}>{fuente.nombre}</a>
            ) : (
              "SECOP"
            )}{" "}
            · Corte {datos.meta.corteDatos} · COP
          </span>
          <Link href="/atlas?vista=territorio">
            Explorar el territorio en el Atlas →
          </Link>
        </footer>
      </div>
    </Ciudadana>
  );
}
