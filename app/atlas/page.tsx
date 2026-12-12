import {
  leerTablero,
  listarPagos,
  listarRecibidos,
} from "@control-vivo/kernel";
import Link from "next/link";
import { Icono, Movimiento } from "@/components/atlas/base";
import { Emergencia } from "@/components/atlas/emergencia";
import { Espina } from "@/components/atlas/espina";
import { Flujo } from "@/components/atlas/flujo";
import { Fondos } from "@/components/atlas/fondos";
import { Ontologia } from "@/components/atlas/ontologia";
import { Territorio } from "@/components/atlas/territorio";
import { Refrescar } from "@/components/refrescar";
import { leerDetalle } from "@/lib/atlas/datos";
import { contratos } from "@/lib/atlas/grafo";
import { instantanea } from "@/lib/atlas/instantanea";
import { leerAlertas, leerEspina, leerResumenPublico } from "@/lib/lecturas";
import { sesionActual, WORKSPACE_DEMO } from "@/lib/sesion";
import "./atlas.css";

const vistas = [
  ["flujo", "Flujo", "Sigue el peso"],
  ["territorio", "Territorio", "Contratos por territorio"],
  ["ontologia", "Ontología", "Objetos y acciones"],
  ["espina", "Espina", "Cadena de eventos"],
] as const;

export default async function Atlas({ searchParams }: PageProps<"/atlas">) {
  const [sesion, consulta] = await Promise.all([sesionActual(), searchParams]);
  const id = sesion?.workspaceId ?? WORKSPACE_DEMO;
  const [vista, , titulo] =
    vistas.find(([clave]) => clave === consulta.vista) ?? vistas[0];
  const { datos, real } = await instantanea();
  const fuente =
    datos.meta.fuentes.find((f) => f.id === "jbjy-vk9h") ??
    datos.meta.fuentes[0];
  const [tablero, resumen, detalle, pagos, cadena, avisos, recibidos] =
    await Promise.all([
      vista === "territorio"
        ? undefined
        : vista === "flujo"
          ? leerTablero(id).catch(() => undefined)
          : leerTablero(id),
      vista === "flujo"
        ? leerResumenPublico(id).catch(() => undefined)
        : vista === "espina"
          ? leerResumenPublico(id)
          : undefined,
      sesion && vista !== "espina"
        ? leerDetalle(id, vista === "territorio").catch((error) => {
            if (vista === "ontologia") throw error;
            return undefined;
          })
        : undefined,
      sesion && vista === "ontologia" ? listarPagos(id) : [],
      sesion && vista === "espina" ? leerEspina(id) : undefined,
      sesion && vista === "espina"
        ? leerAlertas(id, { soloAbiertas: false })
        : undefined,
      sesion && vista === "flujo"
        ? listarRecibidos(id).catch(() => undefined)
        : undefined,
    ]);
  return (
    <main className="atlas">
      <svg width="0" height="0" aria-hidden="true" className="absolute">
        <filter id="refraccion">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".018"
            numOctaves="2"
            result="onda"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="onda"
            scale="8"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>
      <div className="marco">
        <header>
          <Link href={sesion ? "/mesa" : "/"} className="marca">
            <Icono tipo="flujo" />
            Control Vivo <span>/</span> Atlas
          </Link>
          <nav aria-label="Vistas del Atlas" className="vidrio">
            {vistas.map(([clave, nombre]) => (
              <Link
                key={clave}
                href={`/atlas?vista=${clave}`}
                className={vista === clave ? "vidrio activo" : ""}
                aria-current={vista === clave ? "page" : undefined}
              >
                <Icono tipo={clave} />
                {nombre}
              </Link>
            ))}
          </nav>
          <div className="demo">
            {real ? "Datos reales · SECOP II" : "Muestra ficticia · SECOP II"}
          </div>
        </header>
        <Movimiento>
          <div className="encabezado">
            <div>
              <div className="ceja">
                {vista === "flujo" || vista === "territorio"
                  ? "Contratación pública · Sismo"
                  : "Plataforma · Demo ficticia"}
              </div>
              <h1>{titulo}</h1>
            </div>
            <div className="estado">
              {tablero && vista !== "flujo" && vista !== "territorio" && (
                <Refrescar leidoEn={tablero.actualizadoEn} />
              )}
              {!sesion && <Link href="/entrar">Ingresar a la Mesa ↗</Link>}
            </div>
          </div>
          <div className="fuentes">
            <a href={fuente.url} target="_blank" rel="noreferrer">
              {fuente.nombre} · {fuente.id} ↗
            </a>{" "}
            · {fuente.publicador} · {real ? "Corte" : "Corte ficticio"}{" "}
            {datos.meta.corteDatos.slice(0, 10)}
          </div>
          {vista === "flujo" && (
            <Fondos
              datos={datos}
              real={real}
              controles={
                tablero && (
                  <div className="puertas vidrio">
                    <div className="fila">
                      <strong>Controles del espacio · Demo ficticia</strong>
                      <Refrescar leidoEn={tablero.actualizadoEn} />
                    </div>
                    <div className="pasos">
                      <span>{tablero.rubros.length} topes por rubro</span>
                      <span>
                        {detalle?.proveedores.length} Proveedores · RUES
                        simulado
                      </span>
                      <span>
                        {detalle?.facturas.length} Facturas · DIAN simulada
                      </span>
                      <span>{recibidos?.length} Recibidos</span>
                      <span className="bloqueo">
                        {resumen?.intentosBloqueados} bloqueos
                      </span>
                    </div>
                    <small>
                      El ejercicio de cupos se muestra debajo del flujo. Los
                      controles no se aplicaron a los contratos publicados en
                      SECOP II.
                    </small>
                  </div>
                )
              }
            >
              {tablero && resumen && (
                <Flujo
                  tablero={
                    sesion
                      ? tablero
                      : {
                          ...tablero,
                          workspaceId: "",
                          rubros: tablero.rubros.map((r) => ({
                            ...r,
                            rubroId: r.codigo,
                          })),
                        }
                  }
                  detalle={detalle}
                  resumen={resumen}
                />
              )}
            </Fondos>
          )}
          {vista === "territorio" && (
            <Territorio datos={datos} real={real}>
              {detalle && <Emergencia detalle={detalle} />}
            </Territorio>
          )}
          {vista === "ontologia" && (
            <Ontologia
              acciones={contratos()}
              detalle={detalle}
              pagos={pagos.map(({ pagoId, facturaId, montoCop }) => ({
                pagoId,
                facturaId,
                montoCop,
              }))}
            />
          )}
          {vista === "espina" && resumen && (
            <Espina
              cadena={cadena}
              resumen={resumen}
              avisos={
                avisos?.filas.map(({ actionId, creadoEn, codigo }) => ({
                  actionId,
                  creadoEn,
                  codigo,
                })) ?? []
              }
            />
          )}
        </Movimiento>
      </div>
    </main>
  );
}
