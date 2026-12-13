import {
  leerReglas,
  type Resultado,
  ROTULO_REGLAS,
} from "@/components/landing/reglas";
import type { Sismo } from "@/lib/atlas/sismo";
import { formatearPorcentaje, proporcionBps } from "@/lib/formato";
import informe from "@/public/datos/sismo/reproduccion.json";
import { Monto, Panel, Tabla } from "./panel";

const motivos = {
  PERSONA_NATURAL: "Persona natural, sin registro empresarial aplicable",
  SIN_MAPEO: "Sin rubro compatible",
  REGISTRO_INCOMPLETO: "Registro incompleto",
  MONTO_CERO: "Valor de contrato en cero",
};
const estados = [
  ["permitidos", "Permitidos", "var(--pago)"],
  ["revision", "En revisión", "var(--factura)"],
  ["bloqueados", "Bloqueados", "var(--rubro)"],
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
      vista="cobertura"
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
        La simulación usa topes de prueba y rubros estimados. Los resultados
        describen cómo habría decidido el motor. SECOP no informa estos
        bloqueos.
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
      vista="cobertura"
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
  const totales = filas.map((s) => estados.reduce((n, [k]) => n + s[k], 0));
  const maximo = Math.max(...totales, 1);
  return (
    <Panel
      id="semanas"
      titulo="Decisiones simuladas por semana de firma"
      fuente={fuente}
      vista="cobertura"
    >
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
}: {
  datos: Sismo;
  fuente: string;
}) {
  const reglas = await leerReglas(datos);
  const simulacion =
    datos.reproduccion?.corteDatos === informe.corteDatos &&
    datos.reproduccion.motorCommit === informe.motorCommit;
  return (
    <>
      {simulacion && <Cobertura fuente={fuente} />}
      {reglas.length > 0 && (
        <Reglas reglas={reglas} fuente={`${fuente} · RUES`} />
      )}
      {simulacion && <Semanas fuente={fuente} />}
    </>
  );
}
