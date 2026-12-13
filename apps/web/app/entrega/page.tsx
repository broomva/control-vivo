import type { Metadata } from "next";
import Link from "next/link";
import { WHATSAPP } from "@/components/landing/relato";
import "./entrega.css";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Entrega para el jurado · Control Vivo",
  description:
    "Enlaces clave, criterios del reto y recorrido guiado (5 min sugeridos) para evaluar Control Vivo en el reto Reconstrucción, planteado por el PNUD y SIGOB.",
};

const REPO_URL = "https://github.com/broomva/control-vivo";

const CRITERIOS = [
  { nombre: "Impacto público", peso: "30 %" },
  { nombre: "Solución técnica", peso: "25 %" },
  { nombre: "Innovación", peso: "20 %" },
  { nombre: "Viabilidad", peso: "15 %" },
  { nombre: "Pitch", peso: "10 %" },
] as const;

interface EnlaceJurado {
  nombre: string;
  href: string;
  rutaVisible: string;
  externo?: boolean;
  descarga?: boolean;
  nota?: string;
  secundario?: { texto: string; href: string };
  mirar: string;
  criterios: readonly string[];
  punto?: "vivo" | "agente";
}

const ENLACES: readonly EnlaceJurado[] = [
  {
    nombre: "Portada",
    href: "/",
    rutaVisible: "control-vivo.vercel.app",
    mirar:
      "Recorra las escenas con el corte SECOP II al 2026-12-12 (979 contratos en 74 municipios), la regla visual del cupo dinámico (Tope = fondo vigente × porcentaje del rubro) y la marca de verificaciones DIAN y RUES simuladas.",
    criterios: ["Pitch 10 %", "Viabilidad 15 %", "Impacto público 30 %"],
  },
  {
    nombre: "Vista Ciudadana",
    href: "/vista",
    rutaVisible: "/vista",
    mirar:
      "Sin iniciar sesión, busque «Calima» o cualquier entidad, proveedor, municipio o contrato. Compare lo contratado, facturado y pagado y abra el expediente oficial en SECOP II.",
    criterios: ["Impacto público 30 %", "Viabilidad 15 %"],
  },
  {
    nombre: "Atlas de datos",
    href: "/atlas",
    rutaVisible: "/atlas",
    mirar:
      "En Flujo, seleccione una fuente de financiación para rastrear los $ 237.978.857.557 contratados hasta los $ 27.443.916.214 facturados y $ 20.177.191.226 pagados según SECOP II. Cambie a Territorio y Proveedores para explorar los 74 municipios y 143 proveedores jurídicos.",
    criterios: ["Impacto público 30 %", "Solución técnica 25 %"],
  },
  {
    nombre: "Ingreso ciudadano (WhatsApp y Google)",
    href: "/entrar",
    rutaVisible: "/entrar",
    mirar:
      "Compruebe el ingreso ciudadano con código por WhatsApp o con cuenta de Google, que redirige a la Vista Ciudadana (/vista) y permanece separado de las cuentas oficiales de la Mesa de Control.",
    criterios: ["Viabilidad 15 %", "Innovación 20 %"],
  },
  {
    nombre: "Mesa de Control",
    href: "/mesa",
    rutaVisible: "/mesa (vía /entrar)",
    nota: "Cuenta de evaluación de solo lectura entregada por separado. Las escrituras por rol (403 en solo lectura) requieren cuentas separadas bajo solicitud.",
    secundario: { texto: "Ir a /entrar", href: "/entrar" },
    mirar:
      "Lea todas las vistas de la Mesa: saldos por rubro, flujo del fondo y grafo de actores (/mesa), alertas abiertas (/mesa/alertas), vistas internas (/mesa/atlas) y la cadena de eventos con ✓ Cadena íntegra (/mesa/espina).",
    criterios: [
      "Impacto público 30 %",
      "Solución técnica 25 %",
      "Innovación 20 %",
    ],
  },
  {
    nombre: "API abierta OCDS 1.1",
    href: "/api/publico/ocds",
    rutaVisible: "/api/publico/ocds",
    descarga: true,
    mirar:
      "Descargue control-vivo-secop-ocds.json sin cuenta: una entrega (release) por contrato del corte SECOP II, validada en pruebas contra los esquemas oficiales de OCDS 1.1.5 con prefijo ocds-provisional-.",
    criterios: ["Viabilidad 15 %", "Solución técnica 25 %"],
  },
  {
    nombre: "Agente por WhatsApp",
    href: WHATSAPP ?? "/#agente",
    rutaVisible: "wa.me/12053515343",
    externo: Boolean(WHATSAPP),
    mirar:
      "Pregunte «¿Qué han contratado en Calima El Darién por el temblor?» y luego «¿Y ya lo pagaron?». Compruebe la memoria de conversación sobre SECOP II y la guarda de salida en el servidor que controla cifras y enlaces.",
    criterios: ["Innovación 20 %", "Pitch 10 %", "Impacto público 30 %"],
    punto: "agente",
  },
  {
    nombre: "Repositorio público",
    href: REPO_URL,
    rutaVisible: "github.com/broomva/control-vivo",
    externo: true,
    mirar:
      "Revise la fórmula pura de cupo dinámico (packages/ontology/src/cupo.ts), los controles de facturas y recibidos (packages/kernel/src/handlers/compras/), la cadena de eventos (espina.ts) y la guía de pruebas (docs/entrega/criterios.md).",
    criterios: ["Solución técnica 25 %", "Innovación 20 %", "Viabilidad 15 %"],
  },
];

interface PasoRecorrido {
  numero: string;
  titulo: string;
  lectura: string;
  escritura: string;
  alerta?: boolean;
  pantallas: readonly { etiqueta: string; href: string }[];
}

const PASOS: readonly PasoRecorrido[] = [
  {
    numero: "Paso 01",
    titulo: "Proveedor validado",
    lectura:
      "Solo lectura (cuenta de evaluación): en /mesa (Actores y recorrido del dinero) y /mesa/atlas (Ontología) revise actores y proveedores registrados; en /mesa/alertas y /mesa/espina verifique los eventos proveedor.inscribir y proveedor.verificar con su origen declarado (simulado o real).",
    escritura:
      "Escritura (cuentas coordinador, ordenador y aprobador bajo solicitud): en /mesa/acciones ejecute Inscribir proveedor, Verificar proveedor por fuente y Resolver revisión del proveedor. Un dígito de verificación inválido del NIT (módulo 11 de la DIAN, sin que esto acredite el RUT) o una lista restrictiva simulada se rechazan; falta de experiencia (menor a 12 meses) o de beneficiarios deja el caso en revisión.",
    pantallas: [
      { etiqueta: "/mesa", href: "/mesa" },
      { etiqueta: "/mesa/atlas", href: "/mesa/atlas" },
      { etiqueta: "/mesa/espina", href: "/mesa/espina" },
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
    ],
  },
  {
    numero: "Paso 02",
    titulo: "Rubro con tope",
    lectura:
      "Solo lectura (cuenta de evaluación): en /mesa consulte el tope vigente, lo usado, lo disponible y el eventual saldo sin respaldo por rubro; en /mesa/espina revise los eventos rubro.crear, rubro.definir_topes y rubro.reasignar_porcentaje con motivo y autor.",
    escritura:
      "Escritura (cuenta coordinador bajo solicitud): en /mesa/acciones ejecute Registrar actor, Comprometer presupuesto, Crear rubro, Definir topes (puntos básicos que suman 10 000, es decir 100 %) y Reasignar porcentaje con motivo obligatorio respetando piso y gasto usado.",
    pantallas: [
      { etiqueta: "/mesa", href: "/mesa" },
      { etiqueta: "/mesa/espina", href: "/mesa/espina" },
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
    ],
  },
  {
    numero: "Paso 03",
    titulo: "Asignación respetando el cupo dinámico",
    lectura:
      "Solo lectura (cuenta de evaluación): en /mesa (Flujo del fondo de la Mesa) y /mesa/atlas (Fondo) compruebe el recálculo del tope al peso entero floor(total × bps / 10 000) y el bloqueo de nuevas asignaciones cuando un retiro deja exceso sin respaldo; en /mesa/espina confirme usuarios distintos en asignacion.apartar y asignacion.aprobar.",
    escritura:
      "Escritura (cuentas ordenador, aprobador y coordinador bajo solicitud): en /mesa/acciones simule y confirme Apartar cupo, apruebe con otra persona en Aprobar asignación y simule Retirar compromiso sobre un aporte vigente para ver el recálculo inmediato del cupo.",
    pantallas: [
      { etiqueta: "/mesa", href: "/mesa" },
      { etiqueta: "/mesa/atlas", href: "/mesa/atlas" },
      { etiqueta: "/mesa/espina", href: "/mesa/espina" },
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
    ],
  },
  {
    numero: "Paso 04",
    titulo: "Factura",
    lectura:
      "Solo lectura (cuenta de evaluación): en /mesa/espina recorra los eventos factura.registrar (aceptados o bloqueados) y en /mesa contraste lo contratado y facturado del corte.",
    escritura:
      "Escritura (cuenta ordenador bajo solicitud): en /mesa/acciones ejecute Registrar factura sobre la asignación aprobada. Exige coincidencia de emisor con el proveedor contratado, formato de CUFE en simulación (o verificación real ante la DIAN si está autorizada), unicidad y acumulado dentro de lo asignado.",
    pantallas: [
      { etiqueta: "/mesa/espina", href: "/mesa/espina" },
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
    ],
  },
  {
    numero: "Paso 05",
    titulo: "Recibido y pago proporcional",
    lectura:
      "Solo lectura (cuenta de evaluación): en /mesa/espina verifique que recibido.registrar proviene de una persona distinta de quien solicitó y aprobó la compra, y revise los eventos pago.registrar y el grafo de actores en /mesa.",
    escritura:
      "Escritura (cuentas receptor y aprobador bajo solicitud): en /mesa/acciones ejecute Registrar recibido con entrega parcial y luego Girar pago. Sin recibido el pago se bloquea. Ningún tablero muestra el saldo retenido: el monto retenido aparece directamente en el resultado de la acción Girar pago en el campo retenidoCop.",
    pantallas: [
      { etiqueta: "/mesa", href: "/mesa" },
      { etiqueta: "/mesa/espina", href: "/mesa/espina" },
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
    ],
  },
  {
    numero: "Paso 06",
    titulo: "La alerta cuando no cuadra",
    lectura:
      "Solo lectura (cuenta de evaluación): abra /mesa/alertas para revisar las alertas abiertas agrupadas por origen con el motivo exacto; en /mesa confirme que los intentos bloqueados no descuentan saldo; y en /mesa/espina verifique el evento bloqueado y la marca ✓ Cadena íntegra sobre la cadena de eventos.",
    escritura:
      "Escritura (cuenta ordenador bajo solicitud): en /mesa/acciones reintente Registrar factura duplicada o excedida, o ejecute Apartar cupo sobre el disponible o al superar el umbral de bloqueo de un artículo comparable (packages/ontology/src/precios.ts distingue umbral de revisión p75 + 10 % frente a umbral de bloqueo 2× mediana).",
    alerta: true,
    pantallas: [
      { etiqueta: "/mesa/alertas", href: "/mesa/alertas" },
      { etiqueta: "/mesa", href: "/mesa" },
      { etiqueta: "/mesa/espina", href: "/mesa/espina" },
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
    ],
  },
];

const PIEZAS_OFICIALES = [
  { pieza: "1. Actores registrados", pasos: "Paso 02 (y /mesa)" },
  { pieza: "2. Rubros y topes", pasos: "Paso 02" },
  { pieza: "3. Proveedores validados", pasos: "Paso 01" },
  { pieza: "4. Asignación con cupo", pasos: "Pasos 03 y 06" },
  { pieza: "5. Factura y recibido", pasos: "Pasos 04, 05 y 06" },
  { pieza: "6. Balance permanente", pasos: "Pasos 02, 03 y 06" },
] as const;

const EN_CURSO = [
  {
    titulo: "Panel «Agente siempre activo» en la Mesa",
    detalle:
      "Panel en /mesa con la cadencia de la ronda programada, las últimas notas agente.nota del espacio y enlaces directos a alertas y cupos.",
  },
  {
    titulo: "Verificaciones de Croma invocadas por el agente",
    detalle:
      "Consultas RUES y DIAN vía Croma ejecutadas directamente desde las herramientas del agente conversacional.",
  },
  {
    titulo: "Facturas reales de SECOP II a través del motor",
    detalle:
      "Reproducción de facturas reales publicadas en SECOP II pasando por las reglas de facturación y alertas del motor.",
  },
] as const;

function DestinoLink({ item }: { item: EnlaceJurado }) {
  if (item.externo) {
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noopener noreferrer"
        className="ev-enlace-titulo"
      >
        {item.nombre} <span aria-hidden="true">↗</span>
      </a>
    );
  }
  if (item.descarga) {
    return (
      <a href={item.href} className="ev-enlace-titulo">
        {item.nombre} <span aria-hidden="true">↓</span>
      </a>
    );
  }
  return (
    <Link href={item.href} prefetch={false} className="ev-enlace-titulo">
      {item.nombre} <span aria-hidden="true">↗</span>
    </Link>
  );
}

export default function Entrega() {
  return (
    <main className="ev-entrega">
      <header className="ev-banda ev-barra">
        <div className="ev-interior ev-barra-contenido">
          <Link href="/" prefetch={false} className="ev-marca">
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
          </Link>
          <span className="ev-barra-seccion">Entrega / Guía del jurado</span>
          <span className="ev-barra-meta">
            Reto Reconstrucción (PNUD y SIGOB) · Equipo J&amp;C
          </span>
        </div>
      </header>

      <section className="ev-banda ev-hero" aria-labelledby="titulo-entrega">
        <div className="ev-interior">
          <p className="ev-etiqueta">Una sola URL para evaluar el producto</p>
          <h1 id="titulo-entrega">Comprar hoy. Revisar antes de pagar.</h1>
          <p className="ev-hero-texto">
            Control Vivo comprueba el <strong>cupo dinámico por rubro</strong>{" "}
            antes de apartar recursos y dispara{" "}
            <strong>alertas y bloqueos de facturación</strong> antes de girar un
            pago. Aquí están todos los enlaces en vivo, seis pasos del recorrido
            (5 min sugeridos) y el estado honesto de lo que sigue en curso.
          </p>
          <ul
            className="ev-criterios"
            aria-label="Criterios oficiales del reto"
          >
            {CRITERIOS.map((criterio) => (
              <li key={criterio.nombre}>
                <span>{criterio.nombre}</span>
                <strong>{criterio.peso}</strong>
              </li>
            ))}
          </ul>
          <nav className="ev-acciones" aria-label="Secciones de la entrega">
            <a href="#enlaces" className="ev-pildora ev-pildora-principal">
              Tabla de enlaces
            </a>
            <a href="#recorrido" className="ev-pildora ev-pildora-secundaria">
              Seis pasos (5 min sugeridos)
            </a>
            <a href="#en-curso" className="ev-pildora ev-pildora-secundaria">
              Elementos en curso
            </a>
          </nav>
        </div>
      </section>

      <section
        id="enlaces"
        className="ev-banda"
        aria-labelledby="titulo-enlaces"
      >
        <div className="ev-interior">
          <div className="ev-cabecera-seccion">
            <p className="ev-etiqueta">
              Acceso directo · 30 s sugeridos por vista
            </p>
            <h2 id="titulo-enlaces">Enlaces para el jurado</h2>
            <p>
              Las consultas públicas sobre el corte real de SECOP II (corte
              2026-12-12) no requieren sesión. El acceso ciudadano con código
              por WhatsApp y Google está en vivo en /entrar. La Mesa de Control
              usa la cuenta de evaluación de solo lectura entregada por
              separado.
            </p>
          </div>
          <div className="ev-hoja">
            <table className="ev-tabla">
              <thead>
                <tr>
                  <th scope="col">Destino</th>
                  <th scope="col">Qué mirar (30 s sugeridos)</th>
                  <th scope="col">Criterio del reto</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {ENLACES.map((item) => (
                  <tr key={item.nombre}>
                    <td>
                      <div className="ev-destino">
                        <DestinoLink item={item} />
                        <span className="ev-ruta">{item.rutaVisible}</span>
                        {item.nota ? (
                          <span className="ev-nota-cuenta">{item.nota}</span>
                        ) : null}
                        {item.secundario ? (
                          <Link
                            href={item.secundario.href}
                            prefetch={false}
                            className="ev-pantalla-link"
                            style={{ alignSelf: "flex-start" }}
                          >
                            {item.secundario.texto}
                          </Link>
                        ) : null}
                      </div>
                    </td>
                    <td>{item.mirar}</td>
                    <td>
                      <div className="ev-criterio-lista">
                        {item.criterios.map((criterio) => (
                          <span key={criterio} className="ev-chip">
                            {criterio}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <span className="ev-estado">
                        <span
                          aria-hidden="true"
                          className={`ev-punto ${
                            item.punto === "agente"
                              ? "ev-punto-agente"
                              : "ev-punto-vivo"
                          }`}
                        />
                        En vivo
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section
        id="recorrido"
        className="ev-banda"
        aria-labelledby="titulo-recorrido"
      >
        <div className="ev-interior">
          <div className="ev-cabecera-seccion">
            <p className="ev-etiqueta">
              Seis pasos del recorrido · 5 min sugeridos
            </p>
            <h2 id="titulo-recorrido">Recorrido guiado en la Mesa</h2>
            <p>
              La cuenta de evaluación entregada por separado es de{" "}
              <strong>solo lectura</strong>: permite revisar todas las vistas de
              la Mesa (saldos, alertas, actores, atlas interno y cadena de
              eventos). En <strong>Acciones</strong>, el sistema filtra por{" "}
              <code>sesion.usuario.rol</code> y exige separación de funciones
              (las escrituras devuelven 403 en solo lectura). Para ejecutar
              escrituras (comprometer, asignar, facturar, recibir y pagar), el
              equipo entrega las cuentas separadas por rol bajo solicitud.
            </p>
          </div>
          <div className="ev-acceso">
            <p>
              <strong>Acceso de evaluación (solo lectura):</strong> inicie
              sesión en{" "}
              <Link
                href="/entrar"
                prefetch={false}
                className="ev-enlace-titulo"
              >
                /entrar
              </Link>{" "}
              para abrir{" "}
              <Link href="/mesa" prefetch={false} className="ev-enlace-titulo">
                /mesa
              </Link>
              ,{" "}
              <Link
                href="/mesa/alertas"
                prefetch={false}
                className="ev-enlace-titulo"
              >
                /mesa/alertas
              </Link>
              ,{" "}
              <Link
                href="/mesa/atlas"
                prefetch={false}
                className="ev-enlace-titulo"
              >
                /mesa/atlas
              </Link>{" "}
              y{" "}
              <Link
                href="/mesa/espina"
                prefetch={false}
                className="ev-enlace-titulo"
              >
                /mesa/espina
              </Link>
              . Si desea ejecutar las acciones de escritura en{" "}
              <Link
                href="/mesa/acciones"
                prefetch={false}
                className="ev-enlace-titulo"
              >
                /mesa/acciones
              </Link>{" "}
              (con <strong>Simular</strong> antes de <strong>Confirmar</strong>
              ), solicite al equipo las cuentas separadas por rol.
            </p>
          </div>
          <ol className="ev-pasos">
            {PASOS.map((paso) => (
              <li key={paso.numero} className="ev-paso">
                <div className="ev-paso-cabecera">
                  <span className="ev-paso-numero">{paso.numero}</span>
                  {paso.alerta ? (
                    <span className="ev-estado">
                      <span
                        aria-hidden="true"
                        className="ev-punto ev-punto-alerta"
                      />
                      Bloqueo y alerta
                    </span>
                  ) : null}
                </div>
                <h3>{paso.titulo}</h3>
                <p>{paso.lectura}</p>
                <p>{paso.escritura}</p>
                <div className="ev-pantallas">
                  {paso.pantallas.map((pantalla) => (
                    <Link
                      key={`${paso.numero}-${pantalla.href}`}
                      href={pantalla.href}
                      prefetch={false}
                      className="ev-pantalla-link"
                    >
                      {pantalla.etiqueta} ↗
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <div
            className="ev-acceso"
            style={{ marginTop: "18px", marginBottom: 0 }}
          >
            <p>
              <strong>
                Correspondencia con las seis piezas oficiales del reto
              </strong>{" "}
              (<code>docs/entrega/criterios.md</code>):{" "}
              {PIEZAS_OFICIALES.map((item, idx) => (
                <span key={item.pieza}>
                  {idx > 0 ? " · " : ""}
                  <strong>{item.pieza}</strong> ({item.pasos})
                </span>
              ))}
              .
            </p>
          </div>
        </div>
      </section>

      <section
        id="en-curso"
        className="ev-banda"
        aria-labelledby="titulo-en-curso"
      >
        <div className="ev-interior">
          <div className="ev-cabecera-seccion">
            <p className="ev-etiqueta">Transparencia de entrega</p>
            <h2 id="titulo-en-curso">Elementos «en curso»</h2>
            <p>
              El ingreso ciudadano con código por WhatsApp y Google ya está en
              vivo en la tabla de enlaces. Estos tres frentes siguen en PRs
              abiertos o en integración y no se declaran en vivo todavía.
            </p>
          </div>
          <ul className="ev-curso-grid">
            {EN_CURSO.map((item) => (
              <li key={item.titulo} className="ev-curso-ficha">
                <span className="ev-estado">
                  <span
                    aria-hidden="true"
                    className="ev-punto ev-punto-curso"
                  />
                  En curso
                </span>
                <h3>{item.titulo}</h3>
                <p>{item.detalle}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="ev-banda">
        <div className="ev-interior ev-pie">
          <span className="ev-pie-pildora">
            Control previo, a tiempo y verificable en SECOP II y en la Mesa.
          </span>
          <nav aria-label="Navegación rápida">
            <Link
              href="/"
              prefetch={false}
              className="ev-pildora ev-pildora-secundaria"
            >
              Portada
            </Link>
            <Link
              href="/vista"
              prefetch={false}
              className="ev-pildora ev-pildora-secundaria"
            >
              Vista Ciudadana
            </Link>
            <Link
              href="/atlas"
              prefetch={false}
              className="ev-pildora ev-pildora-secundaria"
            >
              Atlas
            </Link>
            <Link
              href="/entrar"
              prefetch={false}
              className="ev-pildora ev-pildora-principal"
            >
              Entrar a la Mesa ↗
            </Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
