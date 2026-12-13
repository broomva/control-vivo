import Link from "next/link";
import type { ReactNode } from "react";
import { Territorio } from "@/components/atlas/territorio";
import { fondos } from "@/lib/atlas/fondos";
import type { Sismo } from "@/lib/atlas/sismo";
import { Control } from "./control";
import { fuenteCorte, sedes } from "./corte";
import { Estado } from "./estado";
import { Panel } from "./panel";
import { Participantes } from "./participantes";
import { Ruta } from "./ruta";
import { Geografia } from "./territorio";
import "@/app/atlas/atlas.css";
import "./mesa.css";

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
    ampliado: boolean;
    municipio?: string;
  };
}) {
  const fuente = fuenteCorte(datos);
  const publico = !mesa;
  return (
    <>
      <nav className="mv-indice" aria-label="Preguntas del tablero">
        <a href="#dinero">Dinero</a>
        <a href="#territorio">Territorio</a>
        <a href="#actores">Actores</a>
        <a href="#revision">Alertas y cupo</a>
        <a href="#motor">Motor</a>
        {publico && <a href="#expedientes">Buscar contratos ↓</a>}
      </nav>
      <Estado datos={datos} fuente={fuente} />
      <details id="ruta" className="mv-desglose">
        <summary>Seguir el dinero por fuente, entidad y estado</summary>
        <Ruta
          red={fondos(datos.flujo, datos.contratos, true)}
          capas={datos.flujo.capas}
          total={datos.meta.totales.valorCop}
        />
        <Link href="/atlas" prefetch={false}>
          Explorar por semana en el Atlas ↗
        </Link>
      </details>
      <Geografia
        sedes={sedes(datos)}
        fuente={fuente}
        censo={datos.necesidad?.fuente.nombre}
        ampliado={mesa?.ampliado ?? false}
        publico={publico}
      />
      {mesa?.ampliado && (
        <Panel
          id="municipios"
          titulo="Contratos por municipio"
          fuente={fuente}
          vista="cobertura"
        >
          <div className="atlas">
            <Territorio
              datos={datos}
              senales={false}
              municipio={mesa.municipio}
            />
          </div>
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
