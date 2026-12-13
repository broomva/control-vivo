import { createHash } from "node:crypto";
import type { ReactNode } from "react";
import { fondos } from "@/lib/atlas/fondos";
import { instantanea } from "@/lib/atlas/instantanea";
import type { Sismo } from "@/lib/atlas/sismo";
import { Control } from "./control";
import { fuenteCorte, nombresPublicos, sedes } from "./corte";
import { Desglose } from "./desglose";
import { Estado } from "./estado";
import { Panel } from "./panel";
import { Participantes } from "./participantes";
import { Geografia } from "./territorio";
import "@/app/atlas/atlas.css";
import "./mesa.css";

export function huellaRuta(datos: Sismo) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        datos.meta.corteDatos,
        datos.meta.totales.valorCop,
        datos.flujo,
        datos.contratos,
      ]),
    )
    .digest("hex");
}

export async function cargarRuta(huella: string) {
  "use server";
  const corte = await instantanea();
  if (!corte) return null;
  const datos = nombresPublicos(corte);
  if (huellaRuta(datos) !== huella) return null;
  const { flujo, contratos, meta } = datos;
  return {
    red: fondos(flujo, contratos, true),
    capas: flujo.capas,
    total: meta.totales.valorCop,
  };
}

export async function recorrido({
  datos,
  grafo,
  mesa,
}: {
  datos: Sismo;
  grafo: ReactNode;
  mesa?: {
    fuente: string;
    decisiones: ReactNode;
    conFondo: boolean;
    detalleMunicipal?: ReactNode;
  };
}) {
  const fuente = fuenteCorte(datos);
  const lugares = sedes(datos);
  const publico = !mesa;
  const huella = huellaRuta(datos);
  return (
    <>
      <nav className="mv-indice" aria-label="Preguntas del tablero">
        <a href="#dinero">Dinero</a>
        {lugares.length > 0 && <a href="#territorio">Territorio</a>}
        <a href="#actores">Actores</a>
        <a href="#revision">Alertas y cupo</a>
        <a href="#motor">Motor</a>
        {publico && <a href="#expedientes">Buscar contratos</a>}
      </nav>
      <Estado datos={datos} fuente={fuente} />
      <Desglose key={huella} cargar={cargarRuta.bind(null, huella)} />
      <Geografia
        sedes={lugares}
        fuente={fuente}
        censo={datos.necesidad?.fuente.nombre}
        ampliado={Boolean(mesa?.detalleMunicipal)}
        publico={publico}
      />
      {mesa?.detalleMunicipal && (
        <Panel
          id="municipios"
          titulo="Contratos por municipio"
          fuente={fuente}
          vista="cobertura"
        >
          <div className="atlas">{mesa.detalleMunicipal}</div>
        </Panel>
      )}
      <Panel
        id="actores"
        titulo="¿Quién contrató y con quién?"
        fuente={mesa ? `${fuente} · ${mesa.fuente}` : fuente}
        vista={mesa ? "ontologia" : null}
        clase="mv-banda"
      >
        <p>
          Elige un contrato para ver quién lo firmó, el valor de cada vínculo y
          los pagos reportados.
        </p>
        {grafo}
      </Panel>
      <Participantes datos={datos} fuente={fuente} publico={publico} />
      {
        await Control({
          datos,
          fuente,
          decisiones: mesa?.decisiones,
          conFondo: mesa?.conFondo,
        })
      }
    </>
  );
}
