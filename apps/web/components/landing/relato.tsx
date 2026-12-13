import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { Albergue, Corte } from "./datos";
import { Controles, Grafo } from "./grafo";
import { Movimiento } from "./movimiento";

// Activar con la URL del canal verificado cuando esté disponible.
export const WHATSAPP: string | null = null;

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
    <section id={id} aria-label={titulo}>
      <div className="cv-plano">
        <header>
          <a href="#inicio" className="cv-marca">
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
          </a>
          <span>{titulo}</span>
          <div>{fuente}</div>
        </header>
        <div className="cv-escena">{children}</div>
        <footer>
          <span>{pie}</span>
          <a
            href={`#${siguiente}`}
            aria-label={
              siguiente === "inicio"
                ? "Volver al inicio"
                : "Continuar el recorrido"
            }
          >
            {siguiente === "inicio" ? "↑" : "↓"}
          </a>
        </footer>
      </div>
    </section>
  );
}

function Fuente({ corte }: { corte: Corte }) {
  return corte ? (
    <a href={corte.fuente} target="_blank" rel="noreferrer">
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
      <small>Contratos relacionados con el sismo</small>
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

function Plan({ albergue }: { albergue: Albergue }) {
  if (!albergue)
    return (
      <div className="cv-fondo">
        Consultar fuentes en el Atlas
        <i data-guia="" />
      </div>
    );
  return (
    <div className="cv-plan">
      <div>
        {albergue.fuentes.map((f) => (
          <span key={f.nombre}>
            {f.nombre}
            <b>{f.monto}</b>
          </span>
        ))}
      </div>
      <svg viewBox="0 0 400 78" preserveAspectRatio="none" aria-hidden="true">
        {albergue.fuentes.map((f, i) => {
          const x = (400 * (i + 0.5)) / albergue.fuentes.length;
          return (
            <path
              key={f.nombre}
              d={`M${x} 0C${x} 50 200 18 200 78`}
              pathLength="1"
            />
          );
        })}
      </svg>
      <div className="cv-fondo">
        Albergue temporal
        <i data-guia="" />
      </div>
      <ul>
        {[albergue.entidad, albergue.monto].map((r, i) => (
          <li key={r} style={{ "--i": i } as CSSProperties}>
            {r}
          </li>
        ))}
      </ul>
    </div>
  );
}

// El corte no publica topes aprobados ni retiros del fondo. La animación
// explica la relación entre las variables, sin atribuirle saldos a una entidad.
function Cupo() {
  return (
    <div className="cv-cupo cv-cristal">
      <small>Regla de cálculo · sin escala</small>
      <h3>Tope = fondo vigente × porcentaje del rubro</h3>
      <div className="cv-renglon">Tope antes del retiro</div>
      <div className="cv-barra" />
      <div className="cv-renglon">Tope si se retira un aporte</div>
      <div className="cv-barra cv-menor">
        <i data-guia="" />
      </div>
      <div className="cv-renglon">Lo ya usado se conserva</div>
      <div className="cv-barra cv-usado" />
      <div className="cv-renglon cv-falta">El exceso queda sin respaldo.</div>
    </div>
  );
}

function Telefono({ corte }: { corte: Corte }) {
  return (
    <div className="cv-telefono cv-cristal">
      <strong>
        <i data-guia="" />
        Control Vivo
      </strong>
      <small>WhatsApp · vista previa</small>
      <p>Contratos del sismo en SECOP</p>
      <div className="cv-respuesta">
        {corte ? (
          <>
            Registros públicos de SECOP, corte {corte.corte}.<br />
            Contratos: {corte.cantidad}.<br />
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

export function Relato({ corte }: { corte: Corte }) {
  const albergue = corte?.albergue ?? null;
  const fuente = <Fuente corte={corte} />;
  return (
    <main className="cv-relato">
      <Movimiento sedes={corte?.sedes ?? []} />
      <Escena
        id="inicio"
        titulo="Atlas / Colombia"
        fuente={fuente}
        siguiente="emergencia"
        pie="Soy el agente de IA. Te acompaño desde el aporte hasta el pago."
      >
        <div className="cv-mundo">
          <canvas
            role="img"
            aria-label="Colombia y las sedes municipales de las entidades contratantes del corte de SECOP II"
          />
          <i data-guia="" />
        </div>
        <div className="cv-intro">
          <small>Reconstrucción</small>
          <h1>
            Comprar hoy.
            <br />
            Revisar a tiempo.
          </h1>
          <p>No frena lo urgente, lo hace seguro.</p>
          <a href="#cierre">
            Ir al producto <span>↘</span>
          </a>
        </div>
      </Escena>
      <Escena
        id="emergencia"
        titulo="La emergencia / Alojamiento"
        fuente={fuente}
        siguiente="problema"
        pie="Busco alojamiento temporal. La ayuda tiene que llegar hoy."
      >
        <Casa escena="umbral" />
        <div className="cv-voz">
          <small>Después del sismo</small>
          <h2>¿Dónde duerme esta noche una familia que perdió su casa?</h2>
          <p>En una emergencia hay que comprar de inmediato.</p>
          <small>Imagen ilustrativa generada con IA</small>
          <i data-guia="" />
        </div>
      </Escena>
      <Escena
        id="problema"
        titulo="Atlas / Contratos del sismo"
        fuente={fuente}
        siguiente="plan"
        pie="Consulto en el Atlas cuántos contratos se firmaron por contratación directa."
      >
        <div className="cv-texto">
          <h2>¿Quién revisa antes de pagar?</h2>
          <p>
            Cuando se simplifican los trámites, el control puede llegar después
            del pago. Los datos públicos no dicen quién revisó.
          </p>
          <Link href="/atlas" prefetch={false}>
            Explorar la fuente en el Atlas ↗
          </Link>
        </div>
        <Cifras corte={corte} />
      </Escena>
      <Escena
        id="plan"
        titulo="Plan / Fuentes de financiación"
        fuente={fuente}
        siguiente="cupo"
        pie="Sigo las fuentes de financiación hasta el contrato."
      >
        <div className="cv-texto">
          <h2>Un solo tablero para la ayuda.</h2>
          <p>
            Los aportes públicos y privados se reúnen en el mismo plan. Cada
            rubro muestra cuánto hay, quién aporta y qué falta.
          </p>
          {albergue && (
            <a href={albergue.enlace} target="_blank" rel="noreferrer">
              Consultar el contrato del albergue ↗
            </a>
          )}
        </div>
        <Plan albergue={albergue} />
      </Escena>
      <Escena
        id="cupo"
        titulo="Plan / Cupo dinámico"
        siguiente="ontologia"
        pie="Detecto el faltante. Quien coordina puede reasignar parte de la reserva."
      >
        <div className="cv-texto">
          <h2>
            Sale un aporte.
            <br />
            Cambia el cupo.
          </h2>
          <p>
            El tope de cada rubro es un porcentaje del fondo vigente. Si lo
            usado supera el nuevo tope, el rubro se congela para nuevas
            asignaciones. Lo contratado se conserva.
          </p>
        </div>
        <Cupo />
      </Escena>
      <Escena
        id="ontologia"
        titulo="Ontología / Modelo de la compra"
        fuente={fuente}
        siguiente="controles"
        pie="La ontología conecta la compra con su rubro, su proveedor y sus reglas."
      >
        <h2>Una compra, todos sus vínculos.</h2>
        <Grafo albergue={albergue} />
      </Escena>
      <Escena
        id="controles"
        titulo="Controles / Factura y entrega"
        fuente={fuente}
        siguiente="agente"
        pie="El pago se limita a lo que otra persona confirma que recibió."
      >
        <div className="cv-texto">
          <h2>Antes de mover el dinero.</h2>
          <p>
            La IA señala qué revisar. Las reglas de Control Vivo deciden si la
            operación puede continuar.
          </p>
          {corte?.senal && (
            <blockquote>
              En todo el corte,{" "}
              <a href={corte.senal.fuente} target="_blank" rel="noreferrer">
                {corte.senal.cantidad}{" "}
                {corte.senal.cantidad === 1
                  ? "proveedor se registró"
                  : "proveedores se registraron"}{" "}
                en SECOP II el día del sismo o después ↗
              </a>
              . La fecha por sí sola no indica una irregularidad.
            </blockquote>
          )}
          <small>Consultas DIAN y RUES simuladas</small>
        </div>
        <Controles />
      </Escena>
      <Escena
        id="agente"
        titulo="Agente de IA / Consulta"
        fuente={fuente}
        siguiente="comunidad"
        pie="Reviso alertas y dejo una nota en la Mesa de Control si algo cambia."
      >
        <div className="cv-texto">
          <h2>El agente que te acompañó.</h2>
          <p>
            No mueve dinero por su cuenta. Por WhatsApp podrá mostrar datos
            públicos a la ciudadanía y pendientes a quien aprueba, recibe o
            coordina. Siempre con un enlace a la fuente.
          </p>
          {WHATSAPP ? (
            <a href={WHATSAPP}>Consultar por WhatsApp ↗</a>
          ) : (
            <small>WhatsApp aún no está disponible</small>
          )}
          <div className="cv-nota cv-cristal">
            <i data-guia="" />
            <div>
              <small>Agente de IA · ronda de control</small>
              <strong>Revisar alertas y registrar cambios.</strong>
            </div>
          </div>
        </div>
        <i className="cv-puente" data-guia="" />
        <Telefono corte={corte} />
      </Escena>
      <Escena
        id="comunidad"
        titulo="Vista Ciudadana / Trazabilidad"
        siguiente="cierre"
        pie="Sigo el rastro de cada decisión hasta su origen."
      >
        <div className="cv-texto">
          <h2>Una compra a la vista de todos.</h2>
          <p>
            La Junta de Acción Comunal, el municipio, el departamento y los
            donantes pueden consultar cada compra.
          </p>
          <p>
            Cada decisión queda en un registro encadenado. Cualquier cambio se
            nota.
          </p>
        </div>
        <ol className="cv-cadena">
          {["Asignación", "Contrato", "Factura", "Recibido", "Pago"].map(
            (paso, i) => (
              <li key={paso} style={{ "--i": i } as CSSProperties}>
                <i data-guia="" />
                <strong>{paso}</strong>
                <small>Etapa del control</small>
              </li>
            ),
          )}
        </ol>
      </Escena>
      <Escena
        id="cierre"
        titulo="Control Vivo / J&C"
        fuente={fuente}
        siguiente="inicio"
        pie="Imagen ilustrativa generada con IA. No acredita una entrega."
      >
        <Casa escena="techo" />
        <div className="cv-voz">
          <p>¿Cuándo entregan el alojamiento?</p>
          <p>
            {albergue ? (
              <>
                El{" "}
                <a href={albergue.enlace} target="_blank" rel="noreferrer">
                  contrato del albergue ↗
                </a>{" "}
                se firmó el {albergue.fecha}. La firma no confirma la fecha de
                entrega a cada familia.
              </>
            ) : (
              "La fecha del contrato no confirma la entrega a cada familia."
            )}
          </p>
          <h2>Control previo, a tiempo y para la gente.</h2>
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
        <a href="https://www.naturalearthdata.com/">Natural Earth</a> (dominio
        público) y{" "}
        <a href="https://www.datos.gov.co/d/gdxc-w37w">DANE DIVIPOLA</a>{" "}
        (cabeceras adaptadas bajo{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">
          CC BY-SA 4.0
        </a>
        ).
      </aside>
    </main>
  );
}
