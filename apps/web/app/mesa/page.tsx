import {
  leerPaginaPublica,
  listarPagos,
  listarRecibidos,
} from "@control-vivo/kernel";
import { Flujo } from "@/components/atlas/flujo";
import { Fondo } from "@/components/atlas/fondo";
import { Territorio } from "@/components/atlas/territorio";
import { GrafoActores } from "@/components/grafo";
import { AgenteSiempreActivo } from "@/components/mesa/agente-activo";
import { fuenteCorte, nombresPublicos } from "@/components/mesa/corte";
import { Ejecucion } from "@/components/mesa/ejecucion";
import { nombreVisible, operacion } from "@/components/mesa/indicadores";
import { Agente, Decisiones } from "@/components/mesa/operacion";
import { Panel } from "@/components/mesa/panel";
import { recorrido } from "@/components/mesa/recorrido";
import { Refrescar } from "@/components/refrescar";
import { leerDetalle } from "@/lib/atlas/datos";
import { instantanea } from "@/lib/atlas/instantanea";
import { enlacePublico } from "@/lib/atlas/sismo";
import {
  formatearFrescuraSecop,
  leerUltimaSincronizacionPublica,
} from "@/lib/corte";
import { formatearFecha } from "@/lib/formato";
import { leerNotasAgente, leerResumenPublico } from "@/lib/lecturas";
import { sesionMesa } from "@/lib/mesa";

export default async function TableroMesa({
  searchParams,
}: PageProps<"/mesa">) {
  const { workspaceId: id, usuario } = await sesionMesa();
  const { detalle: ampliar, municipio } = await searchParams;
  const [
    pagina,
    corte,
    detalle,
    pagos,
    recibidos,
    notasAgente,
    sincronizacion,
  ] = await Promise.all([
    leerPaginaPublica(id),
    instantanea(),
    leerDetalle(id),
    listarPagos(id),
    listarRecibidos(id),
    leerNotasAgente(id),
    leerUltimaSincronizacionPublica(id),
  ]);
  if (!pagina)
    return <main>El espacio de trabajo de tu usuario no existe.</main>;
  const datos = corte && nombresPublicos(corte);
  const { tablero } = pagina;
  const estado = operacion(pagina);
  const frescura = formatearFrescuraSecop(sincronizacion?.terminadoEn);
  const interno = `Mesa · PostgreSQL · ${formatearFecha(tablero.actualizadoEn)}`;
  const resumen =
    tablero.totalComprometidoCop !== "0" ? await leerResumenPublico(id) : null;
  const grafo = (
    <GrafoActores
      workspaceId={id}
      lecturas={{ tablero, detalle, pagos, recibidos }}
    />
  );
  const decisiones = (
    <Decisiones
      pagina={pagina}
      estado={estado}
      conReproduccion={resumen?.conReproduccion}
      rol={usuario.rol}
      fuente={interno}
    />
  );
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
              <summary>Fuentes · {frescura ?? datos.meta.corteDatos}</summary>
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
          <div className="mv-reloj">
            <span>Mesa</span>
            <Refrescar leidoEn={tablero.actualizadoEn} />
          </div>
        </div>
      </header>
      {datos ? (
        await recorrido({
          datos,
          grafo,
          mesa: {
            decisiones,
            conFondo: estado.conFondo,
            fuente: interno,
            detalleMunicipal: ampliar === "territorio" && (
              <Territorio
                datos={datos}
                senales={false}
                municipio={
                  typeof municipio === "string" ? municipio : undefined
                }
              />
            ),
          },
        })
      ) : (
        <>
          <p className="mv-vacio">No está disponible el corte de SECOP.</p>
          {decisiones}
          <Panel
            id="actores"
            titulo="Actores de la Mesa"
            fuente={interno}
            vista="ontologia"
          >
            {grafo}
          </Panel>
        </>
      )}
      <AgenteSiempreActivo
        notas={notasAgente}
        fuente={interno}
        conFondo={estado.conFondo}
      />
      <Agente pagina={pagina} fuente={interno} />
      {resumen && (
        <Panel id="fondo" titulo="Flujo del fondo de la Mesa" fuente={interno}>
          <div className="atlas">
            <Fondo conReproduccion={resumen.conReproduccion} />
            <details className="mv-tabla">
              <summary>Explorar cupos y bloqueos</summary>
              <Flujo tablero={tablero} detalle={detalle} resumen={resumen} />
            </details>
          </div>
        </Panel>
      )}
      {datos && <Ejecucion datos={datos} fuente={fuenteCorte(datos)} />}
    </main>
  );
}
