import Link from "next/link";
import type { ReactNode } from "react";
import {
  leerReglas,
  type Resultado,
  ROTULO_REGLAS,
} from "@/components/landing/reglas";
import type { Sismo } from "@/lib/atlas/sismo";
import { formatearPorcentaje, proporcionBps } from "@/lib/formato";
import informe from "@/public/datos/sismo/reproduccion.json";
import { basesSemanales, senalesProveedores } from "./corte";
import { CupoSimulado } from "./cupo-simulado";
import { Monto, Panel, Tabla } from "./panel";
import { rubrosSimulados } from "./perfil";

const rotulosSenales = new Map([
  ["EMPRESA_RECIENTE", "Matrícula reciente en el RUES"],
  ["REGISTRO_SECOP_POSTERIOR", "Registro en SECOP desde el sismo"],
  ["SIN_REGISTRO_ABIERTO", "Sin coincidencia en el registro mercantil abierto"],
  ["SANCION_PREVIA", "Sanción previa registrada en SECOP I"],
]);

const motivos = {
  PERSONA_NATURAL: "Persona natural, sin registro empresarial aplicable",
  SIN_MAPEO: "Sin rubro compatible",
  REGISTRO_INCOMPLETO: "Registro incompleto",
  MONTO_CERO: "Valor de contrato en cero",
};
const estados = [
  ["permitidos", "Permitidos", "var(--pago)"],
  ["revision", "En revisión", "var(--factura)"],
  ["bloqueados", "Alerta alta", "var(--rubro)"],
  ["noEvaluados", "Sin evaluar", "var(--neutro)"],
] as const;

function Cobertura({ fuente }: { fuente: string }) {
  const t = informe.totales;
  const grupos = Object.entries(t.noEvaluados.porMotivo);
  const evaluados = t.contratos - t.noEvaluados.n;
  const porcentaje = proporcionBps(String(evaluados), String(t.contratos));
  return (
    <Panel
      id="control"
      clase="mv-cinco"
      titulo="Alcance de la simulación"
      fuente={fuente}
      vista={null}
    >
      <div className="mv-grande">{formatearPorcentaje(porcentaje)}</div>
      <p>
        El motor pudo evaluar {evaluados} de {t.contratos} contratos con los
        datos publicados.
      </p>
      <div className="mv-segmentos" aria-hidden="true">
        {estados.map(([clave, , color]) => (
          <i key={clave} style={{ flex: t[clave].n, background: color }} />
        ))}
      </div>
      <div className="mv-resultados">
        {estados.map(([clave, nombre, color]) => (
          <div key={clave}>
            <i className="mv-dot" style={{ background: color }} />
            {nombre}
            <b>{t[clave].n}</b>
            <Monto valor={t[clave].valorCop} />
          </div>
        ))}
      </div>
      <h3>¿Qué quedó sin evaluar?</h3>
      <div className="mv-segmentos" aria-hidden="true">
        {grupos.map(([k, g], i) => (
          <i
            key={k}
            style={{
              flex: g.n,
              background: "var(--tinta)",
              opacity: 0.68 - 0.15 * i,
            }}
          />
        ))}
      </div>
      <dl className="mv-lista">
        {grupos.map(([k, g], i) => (
          <div key={k}>
            <dt>
              <i
                className="mv-dot"
                style={{ background: "var(--tinta)", opacity: 0.68 - 0.15 * i }}
              />
              {motivos[k as keyof typeof motivos] ?? k}
            </dt>
            <dd>{g.n}</dd>
          </div>
        ))}
      </dl>
      <p>
        El motor usa topes de simulación y rubros estimados. Los resultados
        describen cómo habría decidido el motor. SECOP no informa estas alertas.
      </p>
    </Panel>
  );
}

function Reglas({ reglas, fuente }: { reglas: Resultado[]; fuente: string }) {
  return (
    <Panel
      id="reglas"
      clase="mv-siete"
      titulo="Reglas de Control Vivo"
      fuente={fuente}
      vista={null}
    >
      <p>{ROTULO_REGLAS}. Cada señal requiere verificación.</p>
      {reglas.map((r) => (
        <details className="mv-regla" key={r.regla}>
          <summary>
            <span>{r.nombre}</span>
            {r.evaluados > 0 ? (
              <>
                <b>
                  {r.marcados} de {r.evaluados} marcados
                </b>
                <span className="mv-medida">
                  <i
                    style={{ width: `${(r.marcados * 100) / r.evaluados}%` }}
                  />
                </span>
              </>
            ) : (
              <>
                <b>
                  {r.revisados !== undefined && `${r.revisados} revisados · `}
                  Sin evaluar
                </b>
                <small>{r.motivoCorto ?? r.motivo}</small>
              </>
            )}
          </summary>
          <p>{r.descripcion}</p>
          {r.ejemplos.map((e) => (
            <a
              key={e.contrato}
              href={e.fuente_url}
              target="_blank"
              rel="noreferrer"
            >
              {e.hechoCorto ?? e.hecho} · {e.contrato} ↗
            </a>
          ))}
        </details>
      ))}
    </Panel>
  );
}

function Semanas({ fuente }: { fuente: string }) {
  const filas = informe.porSemana;
  const { bloqueados, revision } = informe.totales;
  const totales = filas.map((s) => estados.reduce((n, [k]) => n + s[k], 0));
  const maximo = Math.max(...totales, 1);
  return (
    <Panel
      id="semanas"
      clase="mv-siete"
      titulo="Decisiones simuladas por semana de firma"
      fuente={fuente}
      vista={null}
    >
      <div className="mv-grande">{bloqueados.n} alertas altas simuladas</div>
      <p>
        El motor habría levantado alerta alta sobre{" "}
        <Monto valor={bloqueados.valorCop} /> para que actúe la entidad
        competente y enviado otros {revision.n} contratos a revisión.
      </p>
      <div className="mv-claves">
        {estados.map(([k, label, color]) => (
          <span key={k}>
            <i style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
      <div className="mv-histograma" aria-hidden="true">
        {filas.map((s, i) => (
          <div
            key={s.semana}
            title={`${s.semana} · ${estados.map(([k, nombre]) => `${nombre} ${s[k]}`).join(" · ")}`}
          >
            <b>{totales[i]}</b>
            {estados.map(([clave, , color]) => (
              <i
                key={clave}
                style={{
                  background: color,
                  height: `${(100 * s[clave]) / maximo}%`,
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="mv-eje">
        <span>{filas[0]?.semana}</span>Contratos
        <span>{filas.at(-1)?.semana}</span>
      </div>
      <Tabla
        titulo="Ver decisiones por semana"
        campos={["Semana", ...estados.map(([, n]) => n)]}
        filas={filas.map((s) => [s.semana, ...estados.map(([k]) => s[k])])}
      />
    </Panel>
  );
}

export async function Control({
  datos,
  fuente,
  decisiones,
  conFondo,
}: {
  conFondo?: boolean;
  decisiones?: ReactNode;
  datos: Sismo;
  fuente: string;
}) {
  const reglas = await leerReglas(datos);
  const bases = conFondo ? [] : basesSemanales(datos);
  const { cantidad, grupos } = senalesProveedores(datos);
  const simulacion =
    datos.reproduccion?.corteDatos === informe.corteDatos &&
    datos.reproduccion.motorCommit === informe.motorCommit;
  return (
    <>
      <header id="revision" className="mv-pregunta">
        <h2>¿Qué requiere revisión?</h2>
        <p>
          El tope de cada rubro cambia con los aportes al fondo. Si el nuevo
          tope queda por debajo de lo usado, se congelan las nuevas
          asignaciones.
        </p>
        {!decisiones && (
          <p>SECOP no publica los cupos ni las alertas internas de la Mesa.</p>
        )}
      </header>
      {decisiones}
      {bases.length > 0 && (
        <Panel
          id="cupo-simulado"
          titulo="¿Cómo cambia el cupo?"
          fuente={`Perfil de simulación de Control Vivo · ${fuente}`}
          vista={null}
        >
          <p>
            Elige un rubro y una semana. El cálculo aplica el porcentaje de la
            simulación al valor firmado hasta esa semana. No representa un
            presupuesto aprobado.
          </p>
          <CupoSimulado bases={bases} rubros={rubrosSimulados} />
        </Panel>
      )}
      <Panel
        id="senales"
        clase={reglas.length ? "mv-cinco" : ""}
        titulo="Señales en registros públicos"
        fuente={`${fuente} · RUES${grupos.has("SANCION_PREVIA") ? " · Multas y Sanciones de SECOP I" : ""}`}
        vista={null}
      >
        {datos.proveedores.length ? (
          <>
            <div className="mv-grande">
              {cantidad} de {datos.proveedores.length}
            </div>
            <p>
              Proveedores jurídicos con al menos una señal. Una misma empresa
              puede aparecer en varias categorías.
            </p>
            {Array.from(grupos, ([codigo, n]) => (
              <div key={codigo} className="mv-senal">
                <div className="mv-linea">
                  <span>
                    {rotulosSenales.get(codigo) ?? "Otra señal publicada"}
                  </span>
                  <b>{n}</b>
                </div>
                <span className="mv-medida">
                  <i
                    style={{
                      width: `${(100 * n) / datos.proveedores.length}%`,
                    }}
                  />
                </span>
              </div>
            ))}
            <Link
              prefetch={false}
              className="mv-accion"
              href="/atlas?vista=proveedores"
            >
              Consultar proveedores y fuentes ↗
            </Link>
          </>
        ) : (
          <p>Sin registros de proveedores disponibles.</p>
        )}
      </Panel>
      {reglas.length > 0 && (
        <Reglas reglas={reglas} fuente={`${fuente} · RUES`} />
      )}
      <header id="motor" className="mv-pregunta">
        <h2>¿Qué habría decidido el motor?</h2>
        {simulacion && datos.reproduccion ? (
          <p>
            En la simulación,{" "}
            {datos.reproduccion.totales.revision.soloPorDatoNoPublico.n}{" "}
            contratos pasarían a revisión solo por falta de datos públicos.{" "}
            <Link prefetch={false} href="/atlas">
              Ver parámetros en el Atlas ↗
            </Link>
          </p>
        ) : (
          <p>No hay una reproducción verificada para este corte.</p>
        )}
      </header>
      {simulacion && (
        <>
          <Cobertura fuente={`Motor de Control Vivo · ${fuente}`} />
          <Semanas fuente={`Motor de Control Vivo · ${fuente}`} />
        </>
      )}
    </>
  );
}
