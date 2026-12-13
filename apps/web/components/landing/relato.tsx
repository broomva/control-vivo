import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { normalizarTelefono } from "@/lib/acceso-telefono";
import { alcanceSecop, type Corte } from "./datos";
import { Controles, Grafo, Plan, Ronda, Trazabilidad } from "./grafo";
import { Limite } from "./limite";
import { Movimiento } from "./movimiento";
import type { Resultado } from "./reglas";
import { Resultados } from "./resultados";

export function enlaceWhatsApp(valor = "") {
  const numero = normalizarTelefono(valor) ?? normalizarTelefono(`+${valor}`);
  return (
    "https://wa.me/" +
    (numero?.slice(1) ?? "12053515343") +
    "?text=" +
    encodeURIComponent("Hola, quisiera consultar el gasto de la emergencia")
  );
}
export const WHATSAPP = enlaceWhatsApp(
  process.env.NEXT_PUBLIC_CONTROL_VIVO_WA_NUMERO,
);

function Escena({
  id,
  titulo,
  fuente = "Reglas de Control Vivo",
  pie,
  siguiente,
  children,
}: {
  id: string;
  titulo: string;
  fuente?: ReactNode;
  pie: string;
  siguiente: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-label={titulo}
      tabIndex={-1}
      className={
        [
          "plan",
          "cupo",
          "ontologia",
          "controles",
          "agente",
          "comunidad",
        ].includes(id)
          ? "cv-datos"
          : undefined
      }
    >
      <div className="cv-plano">
        <header>
          <div className="cv-marca">
            <svg aria-hidden="true" viewBox="0 0 48 48">
              <rect width="48" height="48" rx="13" fill="currentColor" />
              <path
                d="M8 24h8l5-11 6 22 5-11h8"
                fill="none"
                stroke="var(--papel)"
                strokeWidth="4.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Control Vivo
          </div>
          <span>{titulo}</span>
          <div>{fuente}</div>
        </header>
        <div className="cv-escena">{children}</div>
        <footer>
          <span>
            <b>Agente</b>
            {pie}
          </span>
          <a
            href={`#${siguiente}`}
            aria-label={
              siguiente === "inicio"
                ? "Volver al inicio"
                : `Continuar a ${siguiente}`
            }
          >
            {siguiente === "inicio" ? "↑" : "↓"}
          </a>
        </footer>
      </div>
    </section>
  );
}

function Fuente({
  corte,
  principal = false,
}: {
  corte: Corte;
  principal?: boolean;
}) {
  return corte ? (
    <a
      tabIndex={principal ? undefined : -1}
      href={corte.fuente}
      target="_blank"
      rel="noopener noreferrer"
    >
      Datos reales · SECOP II <span>· Corte {corte.corte} ↗</span>
    </a>
  ) : (
    "Sin corte publicado"
  );
}

function Cifras({ corte }: { corte: Corte }) {
  if (!corte)
    return (
      <p>
        El corte de SECOP II aún no está disponible.
        <i data-guia="" />
      </p>
    );
  return (
    <div className="cv-cifras">
      <small>{alcanceSecop(corte)}</small>
      <strong>{corte.directa} %</strong>
      <p>de los contratos fueron directos, con o sin ofertas.</p>
      <div
        className="cv-tira"
        style={
          { "--fraccion": corte.directos / corte.cantidad } as CSSProperties
        }
      >
        <i data-guia="" />
      </div>
      <dl>
        <div>
          <dt>Contratos</dt>
          <dd>{corte.cantidad}</dd>
        </div>
        <div>
          <dt>Total contratado</dt>
          <dd>{corte.monto}</dd>
        </div>
      </dl>
    </div>
  );
}

function Telefono({ corte }: { corte: Corte }) {
  return (
    <div className="cv-telefono cv-cristal">
      <strong>Control Vivo</strong>
      <small>WhatsApp · vista previa</small>
      <p>{alcanceSecop(corte)}</p>
      <div className="cv-respuesta">
        {corte ? (
          <>
            Registros públicos de SECOP, corte {corte.corte}.<br />
            Valor contratado: {corte.monto}.
          </>
        ) : (
          "El corte aún no está disponible."
        )}
        <Link href="/atlas" prefetch={false}>
          Ver en el Atlas ↗
        </Link>
      </div>
    </div>
  );
}

function Casa({ escena }: { escena: "techo" | "umbral" }) {
  return (
    <div className="cv-foto" data-foto={escena} aria-hidden="true">
      <div />
    </div>
  );
}

export function Relato({
  corte,
  reglas = [],
}: {
  corte: Corte;
  reglas?: Resultado[];
}) {
  const albergue = corte?.albergue ?? null;
  const fuente = <Fuente corte={corte} />;
  return (
    <main className="cv-relato">
      <a className="cv-saltar" href="#problema">
        Saltar al contenido
      </a>
      <Movimiento sedes={corte?.sedes ?? []} />
      <Escena
        id="inicio"
        titulo="Sismo de Calima"
        fuente={<Fuente corte={corte} principal />}
        siguiente="emergencia"
        pie="Escríbeme por WhatsApp para saber qué contrató tu municipio."
      >
        <div className="cv-mundo">
          <canvas
            role="img"
            aria-label="Colombia y las sedes municipales de las entidades contratantes del corte de SECOP II"
          />
          <i data-guia="" />
        </div>
        <div className="cv-intro">
          <h1>Hola, soy el agente de Control Vivo.</h1>
          <p>
            Antes de que los funcionarios paguen una compra por el sismo de
            Calima, reviso el proveedor, el presupuesto y lo que se entregó.
          </p>
          <nav aria-label="Consultar la emergencia">
            <a
              className="cv-whatsapp"
              href={WHATSAPP}
              target="_blank"
              rel="noopener noreferrer"
            >
              Pregúntale al agente por WhatsApp ↗
            </a>
            <Link href="/entrar" prefetch={false}>
              Mesa para funcionarios →
            </Link>
          </nav>
          <div className="cv-publico">
            Para todos{" "}
            <Link href="/atlas" prefetch={false}>
              Atlas
            </Link>
            <Link href="/vista" prefetch={false}>
              Vista Ciudadana
            </Link>
          </div>
        </div>
      </Escena>
      <Escena
        id="emergencia"
        titulo="La emergencia / Alojamiento"
        fuente={fuente}
        siguiente="problema"
        pie="Te muestro cómo reviso la compra de un albergue para familias como la de Ema."
      >
        <Casa escena="umbral" />
        <div className="cv-voz">
          <p>Soy Ema.</p>
          <h2>Desde el temblor, mis nietos y yo dormimos donde mi hermana.</h2>
          <p>Necesitamos un lugar donde quedarnos hoy.</p>
          <i data-guia="" />
        </div>
      </Escena>
      <Escena
        id="problema"
        titulo="Atlas / Búsqueda en SECOP"
        fuente={fuente}
        siguiente="plan"
        pie="En el Atlas te muestro cuántos contratos se firmaron directamente."
      >
        <div className="cv-texto">
          <h2>¿Ya está listo el albergue?</h2>
          <p>
            En una emergencia, el gobierno puede contratar directamente, sin
            esperar una licitación. El contrato público no dice quién revisó si
            las familias recibieron el albergue. Si nadie lo comprueba a tiempo,
            el gobierno podría pagar antes de la entrega.
          </p>
          <Link href="/atlas" prefetch={false}>
            Explorar la fuente en el Atlas ↗
          </Link>
        </div>
        <Cifras corte={corte} />
      </Escena>
      <Escena
        id="plan"
        titulo="Plan / Aportes"
        fuente={fuente}
        siguiente="cupo"
        pie="Te muestro de dónde sale el dinero del contrato."
      >
        <div className="cv-texto">
          <h2>¿Quién paga el albergue?</h2>
          <p>
            En la Mesa, los funcionarios ven cuánto aportan el gobierno y los
            donantes, cuánto cuesta alojar a las familias y cuánto falta para
            cubrir ese gasto.
          </p>
        </div>
        <Plan albergue={albergue} corte={corte?.corte} />
      </Escena>
      <Escena
        id="cupo"
        titulo="Plan / Límites de gasto"
        siguiente="ontologia"
        pie="Si falta dinero, aviso al equipo para que revise qué puede cubrir con la reserva."
      >
        <div className="cv-texto">
          <h2>¿Qué pasa si un donante retira dinero?</h2>
          <p>
            Cada tipo de gasto tiene un límite que depende del dinero
            disponible. Si el fondo se reduce, baja el límite para alojamiento.
            Los contratos firmados se mantienen.
          </p>
        </div>
        <Limite />
      </Escena>
      <Escena
        id="ontologia"
        titulo="Contrato / Proveedor"
        fuente={fuente}
        siguiente="controles"
        pie="Comparo los datos del proveedor con los registros públicos de SECOP y RUES."
      >
        <h2>¿Quién se comprometió a entregar el albergue?</h2>
        <Grafo albergue={albergue} corte={corte?.corte} />
      </Escena>
      <Escena
        id="controles"
        titulo="Controles / Factura y entrega"
        fuente={fuente}
        siguiente="agente"
        pie="Señalo lo que merece una revisión. Una persona autoriza el pago."
      >
        <div className="cv-texto">
          <h2>Solo se paga lo recibido.</h2>
          <p>
            Comparo la factura con lo que otra persona confirma que recibió. Si
            algo no coincide, levanta la alerta para que la entidad competente
            actúe (Contraloría, Procuraduría, acción popular o medida cautelar,
            según el caso). Las organizaciones privadas que se adhieren se
            comprometen a no pagar con una alerta abierta y a pagar solo lo
            recibido.
          </p>
        </div>
        <Controles />
        <div className="cv-senal">
          <Resultados reglas={reglas} corte={corte?.corte} />
          <small>Consultas DIAN y RUES simuladas</small>
        </div>
      </Escena>
      <Escena
        id="agente"
        titulo="Agente de IA / Ronda de control"
        fuente={fuente}
        siguiente="comunidad"
        pie="Reviso alertas y dejo una nota en la Mesa de Control si algo cambia."
      >
        <div className="cv-texto">
          <h2>¿Qué contrató mi municipio?</h2>
          <p>
            Ema y cualquier vecino pueden preguntarme por WhatsApp. Respondo con
            datos públicos y un enlace para comprobarlos.
          </p>
        </div>
        <Ronda corte={corte}>
          <Telefono corte={corte} />
          <a href={WHATSAPP} target="_blank" rel="noopener noreferrer">
            Consultar por WhatsApp <span aria-hidden="true">↗</span>
          </a>
        </Ronda>
      </Escena>
      <Escena
        id="comunidad"
        titulo="Vista Ciudadana / Compras"
        fuente={fuente}
        siguiente="cierre"
        pie="Sigo el rastro de cada decisión hasta su origen."
      >
        <div className="cv-texto">
          <h2>Una compra a la vista de todos.</h2>
          <p>
            Consulta el contrato, las facturas publicadas y el total pagado.
          </p>
        </div>
        <Trazabilidad albergue={albergue} />
        <div className="cv-origen">
          {albergue && (
            <a href={albergue.enlace} target="_blank" rel="noopener noreferrer">
              Albergue temporal · Ver contrato en SECOP II ↗
            </a>
          )}
          <span>
            {corte ? `Fuente: SECOP II, corte ${corte.corte}. ` : ""}
            Estos datos no confirman quién autorizó el gasto ni quién recibió la
            entrega.
          </span>
        </div>
      </Escena>
      <Escena
        id="cierre"
        titulo="Control Vivo / J&C"
        fuente={fuente}
        siguiente="inicio"
        pie="Te acompaño a consultar el contrato y seguir los pagos."
      >
        <Casa escena="techo" />
        <div className="cv-voz">
          <p>Ahora sé qué preguntar. ¿Cuándo entregan el alojamiento?</p>
          <p>
            {albergue ? (
              <>
                El{" "}
                <a
                  href={albergue.enlace}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  contrato del albergue ↗
                </a>{" "}
                se firmó el{" "}
                <time dateTime={albergue.fecha}>{albergue.fecha}</time>
                {corte ? ` (SECOP II, corte ${corte.corte})` : ""}. La firma no
                confirma la fecha de entrega a cada familia.
              </>
            ) : (
              "La fecha del contrato no confirma la entrega a cada familia."
            )}
          </p>
          <h2>Control Vivo. Control previo, a tiempo y para la gente.</h2>
          <nav aria-label="Entrar al producto">
            <Link href="/vista" prefetch={false}>
              Vista Ciudadana ↗
            </Link>
            <Link href="/entrar" prefetch={false}>
              Mesa de Control ↗
            </Link>
            <Link href="/atlas" prefetch={false}>
              Atlas ↗
            </Link>
          </nav>
          <i data-guia="" />
        </div>
      </Escena>
      <aside className="cv-creditos">
        Cartografía de{" "}
        <a
          href="https://www.naturalearthdata.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Natural Earth
        </a>{" "}
        (dominio público) y{" "}
        <a
          href="https://www.datos.gov.co/d/gdxc-w37w"
          target="_blank"
          rel="noopener noreferrer"
        >
          DANE DIVIPOLA
        </a>{" "}
        ({corte ? `datos.gov.co, corte ${corte.corte}; ` : ""}cabeceras
        adaptadas bajo{" "}
        <a
          href="https://creativecommons.org/licenses/by-sa/4.0/"
          target="_blank"
          rel="noopener noreferrer"
        >
          CC BY-SA 4.0
        </a>
        ).
      </aside>
    </main>
  );
}
