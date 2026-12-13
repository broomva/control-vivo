import type { Metadata } from "next";
import Link from "next/link";
import { WHATSAPP } from "@/components/landing/relato";
import "./entrega.css";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Entrega para el jurado · Control Vivo",
  description:
    "Enlaces clave, criterios del reto y recorrido guiado de 5 minutos para evaluar Control Vivo en el reto Reconstrucción, planteado por el PNUD y SIGOB.",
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
    nombre: "Mesa de Control",
    href: "/mesa",
    rutaVisible: "/mesa (vía /entrar)",
    nota: "Requiere iniciar sesión con la cuenta de evaluación entregada por separado.",
    secundario: { texto: "Ir a /entrar", href: "/entrar" },
    mirar:
      "Revise el saldo por rubro (tope, usado, disponible y sin respaldo), simule acciones antes de confirmar en Acciones, revise los bloqueos en Alertas y verifique la integridad de la cadena en Espina.",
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
      "Revise la fórmula pura de cupo dinámico (packages/ontology/src/cupo.ts), los controles de facturas y recibidos (packages/kernel/src/handlers/compras/), la cadena encadenada (espina.ts) y la guía de pruebas (docs/entrega/criterios.md).",
    criterios: ["Solución técnica 25 %", "Innovación 20 %", "Viabilidad 15 %"],
  },
];

interface PasoRecorrido {
  numero: string;
  titulo: string;
  rolAccion: string;
  detalle: string;
  alerta?: boolean;
  pantallas: readonly { etiqueta: string; href: string }[];
}

const PASOS: readonly PasoRecorrido[] = [
  {
    numero: "Paso 01",
    titulo: "Proveedor validado",
    rolAccion:
      "Coordinador u ordenador · Inscribir proveedor y Verificar proveedor por fuente",
    detalle:
      "Valida el dígito de verificación del NIT (módulo 11 de la DIAN, sin que esto acredite el RUT) y la lista restrictiva simulada, y revisa antigüedad (menor a 12 meses), beneficiarios finales declarados y contratos previos. Sin experiencia o beneficiarios queda en revisión hasta que un aprobador ejecute Resolver revisión del proveedor. La verificación por fuente declara explícitamente si fue simulada o real.",
    pantallas: [{ etiqueta: "/mesa/acciones", href: "/mesa/acciones" }],
  },
  {
    numero: "Paso 02",
    titulo: "Rubro con tope",
    rolAccion:
      "Coordinador · Crear rubro, Definir topes y Reasignar porcentaje",
    detalle:
      "Cada rubro define un porcentaje entero en puntos básicos (suman 10 000, es decir 100 %) con piso protegido. Al trasladar porcentaje con Reasignar porcentaje se exige motivo, se respeta lo ya usado y quedan registrados en la espina los porcentajes anterior y nuevo junto con quién confirmó.",
    pantallas: [
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
      { etiqueta: "/mesa", href: "/mesa" },
      { etiqueta: "/mesa/espina", href: "/mesa/espina" },
    ],
  },
  {
    numero: "Paso 03",
    titulo: "Asignación respetando el cupo dinámico",
    rolAccion:
      "Ordenador: Apartar cupo · Aprobador: Aprobar asignación · Coordinador: Retirar compromiso",
    detalle:
      "Primero simule y luego confirme Apartar cupo comparando con el Cuadre en vivo. Apruebe con otra persona en Aprobar asignación. Para ver el cupo dinámico en acción, simule Retirar compromiso sobre un aporte vigente: el tope de cada rubro baja a floor(total × bps / 10 000), el exceso figura sin respaldo, lo ya contratado se conserva y se congelan nuevas asignaciones.",
    pantallas: [
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
      { etiqueta: "/mesa", href: "/mesa" },
    ],
  },
  {
    numero: "Paso 04",
    titulo: "Factura",
    rolAccion: "Ordenador · Registrar factura",
    detalle:
      "Vincule la factura a la asignación aprobada. El motor exige que el emisor coincida con el proveedor contratado, revisa el formato del CUFE en modo simulado (o ante la DIAN si hay verificación real autorizada), comprueba unicidad y valida que el acumulado no supere lo asignado.",
    pantallas: [{ etiqueta: "/mesa/acciones", href: "/mesa/acciones" }],
  },
  {
    numero: "Paso 05",
    titulo: "Recibido y pago proporcional",
    rolAccion: "Receptor: Registrar recibido · Aprobador: Girar pago",
    detalle:
      "Quien solicitó o aprobó la asignación no puede registrar el recibido. Sin recibido, el pago se bloquea. Con una entrega parcial (recibido menor a lo esperado), Girar pago habilita solo la proporción entregada y retiene el saldo pendiente, visible al instante en el tablero.",
    pantallas: [
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
      { etiqueta: "/mesa", href: "/mesa" },
    ],
  },
  {
    numero: "Paso 06",
    titulo: "La alerta cuando no cuadra",
    rolAccion:
      "Ordenador · Reintentar Registrar factura duplicada o excedida, o Apartar cupo sobre tope",
    detalle:
      "Intente registrar de nuevo la misma factura (mismo CUFE o mismo emisor, número normalizado y tipo) o exceder el saldo disponible o el precio de referencia. Al confirmar, el motor bloquea el gasto antes de mover dinero, guarda la alerta abierta en Alertas, mantiene intacto el saldo en el Tablero y registra el intento en la Espina con ✓ Cadena íntegra.",
    alerta: true,
    pantallas: [
      { etiqueta: "/mesa/acciones", href: "/mesa/acciones" },
      { etiqueta: "/mesa/alertas", href: "/mesa/alertas" },
      { etiqueta: "/mesa/espina", href: "/mesa/espina" },
    ],
  },
];

const EN_CURSO = [
  {
    titulo: "Inicio de sesión con WhatsApp y Google",
    detalle:
      "Acceso ciudadano mediante código por WhatsApp y Google OAuth en /entrar, separado de las cuentas oficiales de la Mesa de Control.",
  },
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
            pago. Aquí están todos los enlaces en vivo, el recorrido guiado de 5
            minutos sobre el ciclo completo del reto y el estado honesto de lo
            que sigue en curso.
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
              Recorrido de 5 minutos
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
              Acceso directo · 30 segundos por vista
            </p>
            <h2 id="titulo-enlaces">Enlaces para el jurado</h2>
            <p>
              Las consultas públicas sobre el corte real de SECOP II (corte
              2026-12-12) no requieren sesión. La Mesa de Control usa la cuenta
              de evaluación entregada por separado.
            </p>
          </div>
          <div className="ev-hoja">
            <table className="ev-tabla">
              <thead>
                <tr>
                  <th scope="col">Destino</th>
                  <th scope="col">Qué mirar en 30 segundos</th>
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
            <p className="ev-etiqueta">Ciclo completo · 5 minutos</p>
            <h2 id="titulo-recorrido">Recorrido guiado en la Mesa</h2>
            <p>
              Cada acción permite <strong>Simular</strong> (ejecuta las reglas y
              revierte la transacción sin guardar) antes de{" "}
              <strong>Confirmar</strong>. Siga los seis pasos para comprobar el
              cupo dinámico, la separación de roles y el bloqueo ante
              descuadres.
            </p>
          </div>
          <div className="ev-acceso">
            <p>
              <strong>Antes de empezar:</strong> inicie sesión en{" "}
              <Link
                href="/entrar"
                prefetch={false}
                className="ev-enlace-titulo"
              >
                /entrar
              </Link>{" "}
              con la cuenta de evaluación entregada por separado. Si el tablero
              en{" "}
              <Link href="/mesa" prefetch={false} className="ev-enlace-titulo">
                /mesa
              </Link>{" "}
              aún no tiene aportes vigentes, ejecute{" "}
              <strong>Registrar actor</strong> y{" "}
              <strong>Comprometer presupuesto</strong> como coordinador en{" "}
              <Link
                href="/mesa/acciones"
                prefetch={false}
                className="ev-enlace-titulo"
              >
                /mesa/acciones
              </Link>
              .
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
                <p className="ev-paso-rol">{paso.rolAccion}</p>
                <p>{paso.detalle}</p>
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
              Estos frentes están en PRs abiertos o en integración y no se
              declaran en vivo en esta versión. Quedan separados para
              actualizarse al momento de su fusión.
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
