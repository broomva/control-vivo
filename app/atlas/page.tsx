import {
  ITEMS_REFERENCIA,
  leerTablero,
  listarPagos,
} from "@control-vivo/kernel";
import Link from "next/link";
import { Icono, Movimiento } from "@/components/atlas/base";
import { Espina } from "@/components/atlas/espina";
import { Flujo } from "@/components/atlas/flujo";
import { Ontologia } from "@/components/atlas/ontologia";
import { Territorio } from "@/components/atlas/territorio";
import { Refrescar } from "@/components/refrescar";
import { leerDetalle } from "@/lib/atlas/datos";
import { contratos } from "@/lib/atlas/grafo";
import { leerAlertas, leerEspina, leerResumenPublico } from "@/lib/lecturas";
import { sesionActual, WORKSPACE_DEMO } from "@/lib/sesion";
import "./atlas.css";

const vistas = [
  ["flujo", "Flujo", "Ruta del dinero"],
  ["territorio", "Territorio", "Compras en Colombia"],
  ["ontologia", "Ontología", "Objetos y acciones"],
  ["espina", "Espina", "Cadena de eventos"],
] as const;

export default async function Atlas({ searchParams }: PageProps<"/atlas">) {
  const [sesion, consulta] = await Promise.all([sesionActual(), searchParams]);
  const id = sesion?.workspaceId ?? WORKSPACE_DEMO;
  const [vista, , titulo] =
    vistas.find(([clave]) => clave === consulta.vista) ?? vistas[0];
  const [tablero, resumen, detalle, pagos, cadena, avisos] = await Promise.all([
    leerTablero(id),
    leerResumenPublico(id),
    sesion && vista !== "espina"
      ? leerDetalle(id, vista === "territorio")
      : undefined,
    sesion && vista === "ontologia" ? listarPagos(id) : [],
    sesion && vista === "espina" ? leerEspina(id) : undefined,
    sesion && vista === "espina"
      ? leerAlertas(id, { soloAbiertas: false })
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
          <div className="demo">Demo · Datos ficticios</div>
        </header>
        {tablero ? (
          <Movimiento>
            <div className="encabezado">
              <div>
                <div className="ceja">
                  {sesion ? "Mesa de control" : "Vista ciudadana"}
                </div>
                <h1>{titulo}</h1>
              </div>
              <div className="estado">
                <Refrescar leidoEn={tablero.actualizadoEn} />
                {!sesion && <Link href="/entrar">Ingresar a la Mesa ↗</Link>}
              </div>
            </div>
            {vista === "flujo" && (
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
            {vista === "territorio" && (
              <Territorio
                detalle={detalle}
                catalogo={Object.fromEntries(
                  ITEMS_REFERENCIA.map((i) => [i.clave, i.nombre]),
                )}
              />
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
            {vista === "espina" && (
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
        ) : (
          <p>Sin emergencia publicada.</p>
        )}
      </div>
    </main>
  );
}
