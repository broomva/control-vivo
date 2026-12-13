import type {
  EtapaVista,
  MetricaReto,
  MontosPorEtapa,
} from "@control-vivo/kernel";
import Link from "next/link";
import { RutasControl } from "@/components/rutas-control";
import {
  formatearCop,
  formatearPorcentaje,
  proporcionBps,
} from "@/lib/formato";
import {
  type AlertaPublica,
  type CompraPublica,
  ESTADOS,
  enlaceVista,
  formatearDia,
  REGLA_NO_CATALOGADA,
  type VistaCiudadana,
} from "@/lib/vista";

/**
 * La Vista Ciudadana con filtros. Todo se dibuja en el servidor desde la
 * dirección: los filtros son enlaces y un formulario GET, sin estado en el
 * navegador. Ningún dato de esta vista pasa a un componente de cliente.
 */

const ENLACE = "font-medium underline underline-offset-2";
const ETIQUETA_GRUPO =
  "text-[13px] font-semibold uppercase tracking-wide text-tinta-suave";

function NoHay({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-ficha bg-tenue/60 px-4 py-3.5 text-[15px] text-tinta-suave">
      {children}
    </p>
  );
}

/** Formulario GET: funciona sin JavaScript y deja la selección en la dirección. */
export function Filtros({ datos }: { datos: VistaCiudadana }) {
  const { vista, seleccion } = datos;
  const campo =
    "h-10 w-full rounded-lg border border-linea bg-superficie px-3 text-[15px]";
  return (
    <form
      action="/vista"
      method="get"
      className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
    >
      <label className="flex flex-col gap-1 text-[13px] text-tinta-suave">
        Aportante
        <select
          name="aportante"
          defaultValue={seleccion.aportante ?? ""}
          className={campo}
        >
          <option value="">Todos los aportantes</option>
          {vista.opciones.aportantes.map((a) => (
            <option key={a.actorId} value={a.actorId}>
              {a.nombre}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[13px] text-tinta-suave">
        Rubro
        <select
          name="rubro"
          defaultValue={seleccion.rubro ?? ""}
          className={campo}
        >
          <option value="">Todos los rubros</option>
          {vista.opciones.rubros.map((r) => (
            <option key={r.clave} value={r.clave}>
              {r.nombre}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[13px] text-tinta-suave">
        Estado del dinero
        <select
          name="estado"
          defaultValue={seleccion.estado ?? ""}
          className={campo}
        >
          <option value="">Todos los estados</option>
          {vista.opciones.estados.map((e) => (
            <option key={e} value={e}>
              {ESTADOS[e].nombre}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        className="h-10 rounded-full bg-tinta px-5 text-[14px] font-semibold text-fondo active:scale-[0.97]"
      >
        Ver
      </button>
    </form>
  );
}

/** Lo elegido, con un enlace para quitar cada parte. */
export function Elegido({ datos }: { datos: VistaCiudadana }) {
  const { vista, seleccion } = datos;
  const base = {
    aportante: seleccion.aportante ?? undefined,
    rubro: seleccion.rubro ?? undefined,
    estado: seleccion.estado ?? undefined,
  };
  const partes: { texto: string; quitar: keyof typeof base }[] = [];
  if (vista.filtro.aportante)
    partes.push({ texto: vista.filtro.aportante.nombre, quitar: "aportante" });
  if (vista.filtro.rubro)
    partes.push({ texto: vista.filtro.rubro.nombre, quitar: "rubro" });
  if (vista.filtro.estado)
    partes.push({
      texto: ESTADOS[vista.filtro.estado].nombre,
      quitar: "estado",
    });
  if (!partes.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2">
      {partes.map((p) => (
        <li key={p.quitar}>
          <Link
            href={enlaceVista({ ...base, [p.quitar]: undefined })}
            className="inline-flex h-8 items-center gap-2 rounded-full bg-tinta px-3.5 text-[13px] font-medium text-fondo"
            aria-label={`Quitar el filtro ${p.texto}`}
          >
            {p.texto}
            <span aria-hidden>×</span>
          </Link>
        </li>
      ))}
      <li>
        <Link href={enlaceVista({})} className={`text-[13px] ${ENLACE}`}>
          Ver todo el fondo
        </Link>
      </li>
    </ul>
  );
}

/** Descarga pública de las compras de la emergencia en OCDS 1.1. */
export const ENLACE_OCDS = "/api/publico/ocds";

export function DescargaOcds() {
  return (
    <p className="text-[14px] text-tinta-suave">
      <a href={`${ENLACE_OCDS}?reserva=personas`} download className={ENLACE}>
        Descargar compras en OCDS 1.1 (JSON)
      </a>{" "}
      · los contratos de la selección de SECOP en el estándar de datos de
      contratación abierta.
    </p>
  );
}

/** La meta del reto, con su redacción. */
export const TITULO_METRICA =
  "Porcentaje del gasto asociado a un proveedor validado, un rubro aprobado, una factura y un recibido";

const CAUSAS: { clave: keyof MetricaReto["faltante"]; nombre: string }[] = [
  { clave: "sinFacturaCop", nombre: "sin factura" },
  {
    clave: "compraEnRevisionCop",
    nombre: "compra retenida en revisión antes de facturar",
  },
  { clave: "facturaEnRevisionCop", nombre: "factura retenida en revisión" },
  { clave: "sinRecibidoCop", nombre: "facturado sin recibido" },
  { clave: "proveedorNoValidadoCop", nombre: "proveedor no validado" },
  { clave: "rubroCongeladoCop", nombre: "rubro congelado sobre su tope" },
];

/**
 * La métrica de éxito del reto sobre la selección. La calcula el kernel
 * (`metricaDelReto`); aquí solo se escribe. Sin gasto, un estado neutro.
 */
export function MetricaDelReto({ datos }: { datos: VistaCiudadana }) {
  const { metrica, filtro } = datos.vista;
  const filtrada = Boolean(filtro.aportante || filtro.rubro || filtro.estado);
  const causas = CAUSAS.filter((c) => BigInt(metrica.faltante[c.clave]) > 0n);
  return (
    <div className="flex max-w-3xl flex-col gap-2 rounded-ficha bg-tenue/60 px-4 py-4">
      <p className={ETIQUETA_GRUPO}>Meta del reto</p>
      <h3 className="text-[15px] font-semibold leading-snug">
        {TITULO_METRICA}
      </h3>
      {metrica.porcentajeBps === null ? (
        <p className="text-[15px] text-tinta-suave">
          No hay gasto registrado en esta selección: no hay nada que medir.
        </p>
      ) : (
        <>
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span
              className="cifra text-3xl font-semibold tracking-tight"
              data-metrica={metrica.porcentajeBps}
            >
              {formatearPorcentaje(metrica.porcentajeBps)}
            </span>
            <span className="text-[14px] text-tinta-suave">
              <span className="cifra">
                {formatearCop(metrica.vinculadoCop)}
              </span>{" "}
              de{" "}
              <span className="cifra">{formatearCop(metrica.asignadoCop)}</span>{" "}
              asignados tienen los cuatro vínculos.
            </span>
          </p>
          {BigInt(metrica.pagado.totalCop) > 0n ? (
            <p className="text-[13px] text-tinta-suave">
              <span className="cifra">
                {formatearCop(metrica.pagado.vinculadoCop)}
              </span>{" "}
              de{" "}
              <span className="cifra">
                {formatearCop(metrica.pagado.totalCop)}
              </span>{" "}
              pagados tienen los cuatro vínculos.
            </p>
          ) : null}
          {causas.length ? (
            <p className="text-[13px] text-tinta-suave">
              Lo que falta, por causa:{" "}
              {causas.map((c, i) => (
                <span key={c.clave}>
                  {i ? " · " : ""}
                  {c.nombre}{" "}
                  <span className="cifra">
                    {formatearCop(metrica.faltante[c.clave])}
                  </span>
                </span>
              ))}
              .
            </p>
          ) : null}
        </>
      )}
      {filtrada ? (
        <p className="text-[13px] text-tinta-suave">
          Calculado solo sobre la selección elegida.
        </p>
      ) : null}
      <p className="text-[12px] text-tinta-suave">
        Mide los registros de esta plataforma. Lo recibido se cuenta sobre lo
        facturado con soporte validado, con la misma regla con la que se paga
        una entrega parcial. En los registros públicos del Atlas no se puede
        medir: la cobertura de facturas y entregas publicadas con identificador
        de contrato es parcial, una fecha de entrega publicada no certifica un
        recibido y el CUFE de las facturas no se verificó ante la DIAN.
      </p>
    </div>
  );
}

/** Dónde está el dinero de la selección, etapa por etapa. */
export function Etapas({
  etapas,
  total,
  datos,
}: {
  etapas: MontosPorEtapa;
  total: string;
  datos: VistaCiudadana;
}) {
  const { seleccion } = datos;
  const lista = (Object.keys(ESTADOS) as EtapaVista[]).map((e) => ({
    etapa: e,
    valor: etapas[e],
  }));
  const etiqueta = lista
    .map((l) => `${ESTADOS[l.etapa].nombre} ${formatearCop(l.valor)}`)
    .join(", ");
  return (
    <div className="flex flex-col gap-3">
      <div
        role="img"
        aria-label={etiqueta}
        className="flex h-3 w-full overflow-hidden rounded-[5px] bg-libre"
      >
        {BigInt(total) > 0n
          ? lista.map((l) => (
              <div
                key={l.etapa}
                className={ESTADOS[l.etapa].tono}
                style={{ width: `${proporcionBps(l.valor, total) / 100}%` }}
              />
            ))
          : null}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
        {lista.map((l) => {
          const activo = seleccion.estado === l.etapa;
          return (
            <li key={l.etapa}>
              <Link
                href={enlaceVista({
                  aportante: seleccion.aportante ?? undefined,
                  rubro: seleccion.rubro ?? undefined,
                  estado: activo ? undefined : l.etapa,
                })}
                aria-current={activo ? "true" : undefined}
                className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] ${
                  activo ? "bg-tinta text-fondo" : "hover:bg-tenue"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={`size-1.5 rounded-full ${ESTADOS[l.etapa].tono}`}
                  />
                  {ESTADOS[l.etapa].nombre}
                </span>
                <span className="cifra font-semibold">
                  {formatearCop(l.valor)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** La selección por rubro: cada rubro enlaza a su propia vista. */
export function PorRubro({ datos }: { datos: VistaCiudadana }) {
  const { vista, seleccion } = datos;
  if (!vista.porRubro.length) {
    return <NoHay>No hay compras en esta selección, en ningún rubro.</NoHay>;
  }
  return (
    <ul className="flex flex-col divide-y divide-linea border-y border-linea">
      {vista.porRubro.map((r) => (
        <li key={r.clave} className="flex flex-col gap-2 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Link
              href={enlaceVista({
                aportante: seleccion.aportante ?? undefined,
                rubro: seleccion.rubro === r.clave ? undefined : r.clave,
                estado: seleccion.estado ?? undefined,
              })}
              className={`text-[15px] ${ENLACE}`}
            >
              {r.nombre}
            </Link>
            <span className="cifra text-[14px]">
              {formatearCop(r.asignadoCop)}{" "}
              <span className="text-tinta-suave">
                en {r.compras} {r.compras === 1 ? "compra" : "compras"}
              </span>
            </span>
          </div>
          <BarraEtapas etapas={r.etapas} total={r.asignadoCop} />
        </li>
      ))}
    </ul>
  );
}

function BarraEtapas({
  etapas,
  total,
}: {
  etapas: MontosPorEtapa;
  total: string;
}) {
  const lista = (Object.keys(ESTADOS) as EtapaVista[]).filter(
    (e) => BigInt(etapas[e]) > 0n,
  );
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-2 w-full overflow-hidden rounded-[4px] bg-libre">
        {lista.map((e) => (
          <div
            key={e}
            className={ESTADOS[e].tono}
            style={{ width: `${proporcionBps(etapas[e], total) / 100}%` }}
          />
        ))}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-tinta-suave">
        {lista.map((e) => (
          <span key={e} className="cifra">
            {ESTADOS[e].nombre} {formatearCop(etapas[e])}
          </span>
        ))}
      </p>
    </div>
  );
}

function Alerta({ alerta }: { alerta: AlertaPublica }) {
  return (
    <li className="flex flex-col gap-1 py-3">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-tinta-suave">
        <span className="flex items-center gap-1.5 font-semibold text-tinta">
          <span
            aria-hidden
            className={`size-1.5 rounded-full ${alerta.punto}`}
          />
          {alerta.nivelNombre}
        </span>
        <span className="font-mono">{alerta.fecha}</span>
        {alerta.regla === REGLA_NO_CATALOGADA ? (
          <span>{REGLA_NO_CATALOGADA}</span>
        ) : (
          <span>
            Regla <span className="font-mono">{alerta.regla}</span>
          </span>
        )}
      </p>
      <p className="text-[15px]">{alerta.hecho}</p>
      <RutasControl codigo={alerta.regla} hecho={alerta.hecho} />
      {alerta.compra || alerta.rubro ? (
        <p className="text-[12px] text-tinta-suave">
          {[
            alerta.compra ? `Compra ${alerta.compra}` : null,
            alerta.rubro ? `Rubro ${alerta.rubro}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
    </li>
  );
}

export function Alertas({ datos }: { datos: VistaCiudadana }) {
  if (!datos.alertas.length) {
    return <NoHay>No hay alertas abiertas en esta selección.</NoHay>;
  }
  return (
    <ul className="flex flex-col divide-y divide-linea border-y border-linea">
      {datos.alertas.map((a) => (
        <Alerta key={a.alertaId} alerta={a} />
      ))}
    </ul>
  );
}

const FACTURA: Record<CompraPublica["facturas"][number]["estado"], string> = {
  validada: "Con soporte validado",
  en_revision: "Retenida en revisión",
  rechazada: "Rechazada",
  anulada: "Sin efecto",
};

/** Una compra: de dónde y a quién, sus facturas, su entrega y sus alertas. */
function Compra({
  compra,
  abierta,
  datos,
}: {
  compra: CompraPublica;
  abierta: boolean;
  datos: VistaCiudadana;
}) {
  const { seleccion } = datos;
  return (
    <li id={`compra-${compra.compraId}`} className="scroll-mt-6">
      <details open={abierta} className="group rounded-ficha bg-tenue/60">
        <summary className="flex cursor-pointer list-none flex-col gap-2 px-4 py-3.5">
          <span className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[15px] font-semibold">
              {compra.rubroNombre}
            </span>
            <span className="cifra text-[15px] font-semibold">
              {formatearCop(compra.montoCop)}
            </span>
          </span>
          <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-tinta-suave">
            <span className="font-mono">{compra.referencia}</span>
            <span>{compra.municipio}</span>
            {compra.proveedor.publico && (
              <span>Proveedor: {compra.proveedor.nombre}</span>
            )}
            {compra.aportante.publico && (
              <span>A nombre de: {compra.aportante.nombre}</span>
            )}
            {compra.aprobada ? null : <span>Pendiente de aprobación</span>}
          </span>
          <BarraEtapas etapas={compra.etapas} total={compra.montoCop} />
          <span className="text-[12px] text-tinta-suave group-open:hidden">
            Ver facturas, entrega y alertas
          </span>
        </summary>
        <div className="flex flex-col gap-4 border-t border-linea px-4 py-3.5 text-[14px]">
          <div className="flex flex-col gap-1.5">
            <h4 className="text-[13px] font-semibold">Facturas</h4>
            {compra.facturas.length ? (
              <ul className="flex flex-col gap-1">
                {compra.facturas.map((f) => (
                  <li
                    key={f.orden}
                    className="flex flex-wrap justify-between gap-2"
                  >
                    <span>
                      Factura {f.orden} ·{" "}
                      <span className="font-mono text-[12px]">
                        {formatearDia(f.fecha)}
                      </span>{" "}
                      · {FACTURA[f.estado]}
                    </span>
                    <span className="cifra">{formatearCop(f.montoCop)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-tinta-suave">No hay facturas registradas.</p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <h4 className="text-[13px] font-semibold">Entrega y pago</h4>
            <p>
              {compra.entrega
                ? `Entrega registrada: ${compra.entrega} unidades.`
                : "No hay entregas registradas."}{" "}
              {BigInt(compra.pagadoCop) > 0n
                ? `Pagado: ${formatearCop(compra.pagadoCop)}.`
                : "No hay pagos girados."}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <h4 className="text-[13px] font-semibold">Alertas abiertas</h4>
            {compra.alertas.length ? (
              <ul className="flex flex-col divide-y divide-linea">
                {compra.alertas.map((a) => (
                  <Alerta key={a.alertaId} alerta={a} />
                ))}
              </ul>
            ) : (
              <p className="text-tinta-suave">
                No hay alertas abiertas en esta compra.
              </p>
            )}
          </div>
          <Link
            href={enlaceVista(
              {
                aportante: seleccion.aportante ?? undefined,
                rubro: seleccion.rubro ?? undefined,
                estado: seleccion.estado ?? undefined,
                compra: compra.compraId,
              },
              `compra-${compra.compraId}`,
            )}
            className={`text-[13px] ${ENLACE}`}
          >
            Enlace a esta compra
          </Link>
        </div>
      </details>
    </li>
  );
}

export function Compras({ datos }: { datos: VistaCiudadana }) {
  if (!datos.compras.length) {
    return <NoHay>No hay compras en esta selección.</NoHay>;
  }
  return (
    <ul className="flex flex-col gap-2.5">
      {datos.compras.map((c) => (
        <Compra
          key={c.compraId}
          compra={c}
          abierta={datos.seleccion.compra === c.compraId}
          datos={datos}
        />
      ))}
    </ul>
  );
}

export { ETIQUETA_GRUPO };
