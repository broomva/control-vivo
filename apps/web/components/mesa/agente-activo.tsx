import { RONDA_AGENTE_MINUTOS } from "@control-vivo/ontology";
import Link from "next/link";
import { formatearFecha } from "@/lib/formato";
import type { NotaAgente } from "@/lib/lecturas";
import { Panel } from "./panel";

const REFERENCIA = /^(alerta|rubro):([A-Za-z0-9._-]{1,64})$/;

/**
 * Cada referencia con vista propia en la Mesa se convierte en enlace. Las
 * demás (`origen:`, `estado:`) son huellas internas de la ronda y no se muestran.
 */
export function enlacesDeReferencias(
  referencias: readonly string[],
  conFondo: boolean,
) {
  const vistos = new Set<string>();
  const enlaces: { clave: string; etiqueta: string; href: string }[] = [];
  for (const referencia of referencias) {
    const partes = REFERENCIA.exec(referencia);
    if (!partes || vistos.has(referencia)) continue;
    vistos.add(referencia);
    const [, tipo, valor] = partes;
    enlaces.push(
      tipo === "alerta"
        ? {
            clave: referencia,
            etiqueta: `Alerta ${valor}`,
            href: "/mesa/alertas",
          }
        : {
            clave: referencia,
            etiqueta: `Rubro ${valor}`,
            href: conFondo ? "/mesa#cupos" : "/mesa#actores",
          },
    );
  }
  return enlaces;
}

function Nota({ nota, conFondo }: { nota: NotaAgente; conFondo: boolean }) {
  const enlaces = enlacesDeReferencias(nota.referencias, conFondo);
  return (
    <li className="grid min-w-0 gap-1.5 py-3">
      <time
        dateTime={nota.creadoEn}
        className="font-mono text-xs text-tinta-suave"
      >
        {formatearFecha(nota.creadoEn)} · hora de Colombia
      </time>
      <p className="text-[15px] wrap-anywhere">
        {nota.resumen.trim() || "Nota sin resumen."}
      </p>
      {enlaces.length > 0 && (
        <p className="flex flex-wrap gap-2">
          {enlaces.map(({ clave, etiqueta, href }) => (
            <Link
              key={clave}
              prefetch={false}
              href={href}
              className="inline-flex min-h-8 max-w-full wrap-anywhere items-center gap-1 rounded-full border border-linea px-3 text-[13px] font-medium hover:bg-tenue"
            >
              {etiqueta} <span aria-hidden="true">↗</span>
            </Link>
          ))}
        </p>
      )}
    </li>
  );
}

export function AgenteSiempreActivo({
  notas,
  fuente,
  conFondo,
}: {
  notas: NotaAgente[];
  fuente: string;
  conFondo: boolean;
}) {
  return (
    <Panel
      id="agente-activo"
      titulo="Agente siempre activo"
      vista="espina"
      fuente={fuente}
    >
      <p>
        El agente revisa esta emergencia cada {RONDA_AGENTE_MINUTOS} minutos y
        deja una nota cuando detecta cambios. No firma recibidos ni mueve dinero
        sin una persona.
      </p>
      {notas.length === 0 ? (
        <p data-vacio>Aún no hay notas en esta emergencia.</p>
      ) : (
        <ol
          aria-label="Últimas notas del agente"
          className="grid divide-y divide-linea border-y border-linea"
        >
          {notas.map((nota) => (
            <Nota key={nota.eventoId} nota={nota} conFondo={conFondo} />
          ))}
        </ol>
      )}
      <dl className="grid gap-x-6 gap-y-2 text-[14px] sm:grid-cols-2">
        <div>
          <dt className="font-semibold">WhatsApp</dt>
          <dd className="text-tinta-suave">
            Conversación en vivo para la ciudadanía.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Avisos proactivos</dt>
          <dd className="text-tinta-suave">Próximamente.</dd>
        </div>
      </dl>
    </Panel>
  );
}
