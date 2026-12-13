import { leerPaginaPublica, listarPagos } from "@control-vivo/kernel";
import Link from "next/link";
import { Flujo } from "@/components/atlas/flujo";
import { Fondo } from "@/components/atlas/fondo";
import { Ontologia } from "@/components/atlas/ontologia";
import { Territorio } from "@/components/atlas/territorio";
import { Estado } from "@/components/mesa/estado";
import { nombreVisible, operacion } from "@/components/mesa/indicadores";
import { Agente, Decisiones } from "@/components/mesa/operacion";
import { Monto, Panel } from "@/components/mesa/panel";
import { Ruta } from "@/components/mesa/ruta";
import { Geografia } from "@/components/mesa/territorio";
import { Refrescar } from "@/components/refrescar";
import { leerDetalle } from "@/lib/atlas/datos";
import { cobertura, fondos, pagosInformados } from "@/lib/atlas/fondos";
import { contratos } from "@/lib/atlas/grafo";
import { instantanea } from "@/lib/atlas/instantanea";
import { enlacePublico, type Sismo } from "@/lib/atlas/sismo";
import { formatearFecha } from "@/lib/formato";
import { leerResumenPublico } from "@/lib/lecturas";
import { sesionMesa } from "@/lib/mesa";
import "@/app/atlas/atlas.css";

function nombresPublicos(datos: Sismo): Sismo {
  return {
    ...datos,
    proveedores: datos.proveedores.map((p) => ({
      ...p,
      nombre: nombreVisible(p.nombre),
    })),
    contratos: datos.contratos.map((c) => ({
      ...c,
      entidad: { ...c.entidad, nombre: nombreVisible(c.entidad.nombre) },
      proveedor: {
        ...c.proveedor,
        nombre: c.proveedor.nombre ? nombreVisible(c.proveedor.nombre) : null,
      },
    })),
    flujo: {
      ...datos.flujo,
      nodos: datos.flujo.nodos.map((n) =>
        n.capa === "entidad" || n.capa === "proveedor"
          ? { ...n, etiqueta: nombreVisible(n.etiqueta) }
          : n,
      ),
    },
  };
}

function sedes({ contratos, territorio, necesidad }: Sismo) {
  const grupos = Map.groupBy(contratos, (c) => c.entidad.divipola);
  const censo = new Map(necesidad?.municipios.map((m) => [m.codigo, m]));
  return territorio
    .map((t) => {
      const grupo = grupos.get(t.divipola) ?? [];
      const m = censo.get(t.divipola);
      return {
        ...t,
        pagos: pagosInformados(grupo),
        alcance: cobertura(grupo, t),
        ipm: m?.ipm ?? null,
        porHogar: m?.hogares
          ? String(BigInt(t.valorCop) / BigInt(m.hogares))
          : null,
      };
    })
    .sort((a, b) =>
      BigInt(a.valorCop) > BigInt(b.valorCop)
        ? -1
        : BigInt(a.valorCop) < BigInt(b.valorCop)
          ? 1
          : 0,
    );
}

export default async function TableroMesa({
  searchParams,
}: PageProps<"/mesa">) {
  const { workspaceId: id } = await sesionMesa();
  const { detalle: ampliar } = await searchParams;
  const [pagina, corte, detalle, pagos] = await Promise.all([
    leerPaginaPublica(id),
    instantanea(),
    leerDetalle(id),
    listarPagos(id),
  ]);
  if (!pagina)
    return <main>El espacio de trabajo de tu usuario no existe.</main>;
  const datos = corte && nombresPublicos(corte);
  const { tablero } = pagina;
  const { activa } = operacion(pagina);
  const fuente = `SECOP II · Corte ${datos?.meta.corteDatos}`;
  const interno = `Mesa · PostgreSQL · ${formatearFecha(tablero.actualizadoEn)}`;
  const decisiones = <Decisiones pagina={pagina} fuente={interno} />;
  const resumen = activa ? await leerResumenPublico(id) : null;
  return (
    <main className="mv">
      <header className="mv-cabecera">
        <div>
          <p>{nombreVisible(tablero.nombre)}</p>
          <h1>Mesa de Control</h1>
        </div>
        <div className="mv-lecturas">
          {datos && (
            <details>
              <summary>Fuentes · {datos.meta.corteDatos}</summary>
              <ul>
                {datos.meta.fuentes.map((f) => {
                  const url = enlacePublico(f.url);
                  return (
                    <li key={f.id}>
                      {url ? (
                        <a target="_blank" rel="noreferrer" href={url}>
                          {f.nombre} ↗
                        </a>
                      ) : (
                        f.nombre
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
          <Refrescar leidoEn={tablero.actualizadoEn} />
        </div>
      </header>
      {datos ? (
        <Estado datos={datos} fuente={fuente} />
      ) : (
        <p className="mv-vacio">No está disponible el corte de SECOP II.</p>
      )}
      {activa && decisiones}
      {activa && resumen && tablero.totalComprometidoCop !== "0" && (
        <Panel id="fondo" titulo="Flujo del fondo de la Mesa" fuente={interno}>
          <div className="atlas">
            <Fondo />
            <details className="mv-tabla">
              <summary>Explorar cupos y bloqueos</summary>
              <Flujo tablero={tablero} detalle={detalle} resumen={resumen} />
            </details>
          </div>
        </Panel>
      )}
      {datos && (
        <>
          <Panel
            id="ruta"
            clase="mv-ruta"
            titulo="Ruta del dinero"
            fuente={fuente}
          >
            <div className="mv-linea">
              <strong>
                <Monto valor={datos.meta.totales.valorCop} />
              </strong>
              <Link href="/atlas" prefetch={false}>
                Abrir Atlas público ↗
              </Link>
            </div>
            <Ruta
              red={fondos(datos.flujo, datos.contratos, true)}
              capas={datos.flujo.capas}
              total={datos.meta.totales.valorCop}
            />
          </Panel>
          <Geografia
            sedes={sedes(datos)}
            fuente={fuente}
            censo={datos.necesidad?.fuente.nombre}
          />
          <div className="mv-ampliar">
            <Link
              href={
                ampliar === "territorio"
                  ? "/mesa#territorio"
                  : "/mesa?detalle=territorio#municipios"
              }
              prefetch={false}
            >
              {ampliar === "territorio"
                ? "Cerrar detalle municipal ↑"
                : "Explorar los contratos por municipio ↓"}
            </Link>
          </div>
          {ampliar === "territorio" && (
            <Panel
              id="municipios"
              titulo="Contratos por municipio"
              fuente={fuente}
              vista="cobertura"
            >
              <div className="atlas">
                <Territorio datos={datos} senales={false} />
              </div>
            </Panel>
          )}
        </>
      )}
      <Panel
        id="actores"
        titulo="Actores y decisiones"
        fuente={interno}
        vista="ontologia"
      >
        <div className="atlas">
          <Ontologia
            acciones={contratos()}
            detalle={detalle}
            pagos={pagos.map(({ pagoId, facturaId, montoCop }) => ({
              pagoId,
              facturaId,
              montoCop,
            }))}
          />
        </div>
      </Panel>
      {!activa && decisiones}
      <Agente pagina={pagina} fuente={interno} />
    </main>
  );
}
