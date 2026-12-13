import type { Reproduccion } from "@/lib/atlas/sismo";
import { Barra } from "./resumen";

const nombres = new Map([
  ["PROVEEDOR_EN_REVISION", "Información del proveedor por verificar"],
  ["PROVEEDOR_ACTIVIDAD_AJENA", "Correspondencia entre actividad y rubro"],
  ["PROVEEDOR_SOBRE_MAXIMO", "Monto acumulado sobre el máximo del proveedor"],
  ["DIFERENCIA_ENTRE_FUENTES", "Monto de facturas superior al del contrato"],
  ["FACTURA_FUERA_DE_VIGENCIA", "Factura fuera de la vigencia del contrato"],
  ["PAGO_SIN_FACTURA", "Pago sin factura previa en el corte"],
]);

const niveles = {
  bloqueo: "Alta",
  revision: "Revisión",
  aviso: "Aviso",
} as const;

type Fila = { nombre: string; cantidad: number; nivel?: string };

function contar(
  grupos: { codigo: string; n: number; nivel?: keyof typeof niveles }[],
) {
  const filas = new Map<string, Fila>();
  for (const g of grupos) {
    const nombre = nombres.get(g.codigo) ?? "Otras reglas";
    const nivel = g.nivel && niveles[g.nivel];
    const clave = JSON.stringify([nombre, nivel]);
    const anterior = filas.get(clave);
    filas.set(clave, {
      nombre,
      nivel,
      cantidad: (anterior?.cantidad ?? 0) + g.n,
    });
  }
  return [...filas.values()].sort((a, b) => b.cantidad - a.cantidad);
}

function BarrasAlertas({
  filas,
  etiqueta,
}: {
  filas: Fila[];
  etiqueta: string;
}) {
  const maximo = Math.max(...filas.map((f) => f.cantidad), 1);
  return filas.length ? (
    <ul className="grid gap-3" aria-label={etiqueta}>
      {filas.map(({ nombre, cantidad, nivel }) => (
        <li key={JSON.stringify([nombre, nivel])} className="grid gap-1.5">
          <div className="grid grid-cols-[minmax(0,1fr)_max-content] items-start gap-3">
            <span className="text-[15px] leading-relaxed">
              {nombre}
              {nivel && (
                <small className="ml-2 inline-flex items-center gap-1.5 text-[12px] text-tinta-suave">
                  <i
                    aria-hidden="true"
                    className={`size-1.5 rounded-full ${nivel === niveles.bloqueo ? "bg-bloqueo" : nivel === niveles.revision ? "bg-revision" : "bg-contratada"}`}
                  />
                  {nivel}
                </small>
              )}
            </span>
            <strong className="cifra text-[15px] font-semibold">
              {cantidad}
            </strong>
          </div>
          <Barra proporcion={(cantidad / maximo) * 10000} />
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-[12px] leading-[1.45] text-tinta-suave">
      El corte registra cero alertas en este grupo.
    </p>
  );
}

export function Alertas({ datos }: { datos: Reproduccion | undefined }) {
  const facturacion = datos?.facturacionSecop;
  const contratacion = contar(datos?.porAlerta ?? []);
  const porTipo = contar(facturacion?.porAlerta ?? []);
  const porNivel = [...Map.groupBy(porTipo, (f) => f.nivel ?? "Sin nivel")].map(
    ([nombre, filas]) => ({
      nombre,
      cantidad: filas.reduce((suma, f) => suma + f.cantidad, 0),
    }),
  );

  return (
    <section id="revision" className="grid gap-4" aria-labelledby="vc-revision">
      <header className="grid max-w-[45rem] gap-1.5">
        <h2
          id="vc-revision"
          className="text-[28px] leading-[1.08] font-semibold tracking-[-.025em] sm:text-[34px]"
        >
          Alertas por tipo y nivel
        </h2>
        <p className="text-[15px] leading-relaxed text-tinta-suave">
          La simulación aplica las reglas de Control Vivo al corte de SECOP. En
          entidades públicas, Control Vivo levanta alertas para que la entidad o
          el órgano competente actúe.
        </p>
      </header>
      {datos ? (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <figure
              className="ficha-tonal min-w-0"
              aria-labelledby="vc-alertas-contratacion"
            >
              <figcaption className="mb-3 grid gap-1.5">
                <h3
                  id="vc-alertas-contratacion"
                  className="text-[15px] leading-normal font-semibold tracking-[-.025em]"
                >
                  Contratación por tipo de alerta
                </h3>
                <p className="text-[12px] leading-[1.45] text-tinta-suave">
                  Contratos asociados a cada alerta en la simulación.
                </p>
              </figcaption>
              <BarrasAlertas
                filas={contratacion}
                etiqueta="Tipos de alerta en contratación"
              />
            </figure>
            <figure
              className="ficha-tonal min-w-0"
              aria-labelledby="vc-alertas-facturas"
            >
              <figcaption className="mb-3 grid gap-1.5">
                <h3
                  id="vc-alertas-facturas"
                  className="text-[15px] leading-normal font-semibold tracking-[-.025em]"
                >
                  Alertas en facturas y pagos
                </h3>
                {facturacion && (
                  <p className="text-[12px] leading-[1.45] text-tinta-suave">
                    {facturacion.alertas} alertas registradas en la simulación.
                  </p>
                )}
              </figcaption>
              {facturacion ? (
                <>
                  <BarrasAlertas
                    filas={porTipo}
                    etiqueta="Alertas de facturas y pagos por tipo"
                  />
                  <h4 className="mt-4 mb-2 border-t border-linea pt-3 text-[15px] leading-normal font-semibold tracking-[-.025em]">
                    Distribución por nivel
                  </h4>
                  <BarrasAlertas
                    filas={porNivel}
                    etiqueta="Alertas de facturas y pagos por nivel"
                  />
                </>
              ) : (
                <p className="text-[12px] leading-[1.45] text-tinta-suave">
                  El corte carece de un resumen de alertas para facturas y
                  pagos.
                </p>
              )}
            </figure>
          </div>
          <p className="text-[12px] leading-[1.45] text-tinta-suave">
            Fuente ·{" "}
            <a
              href="/datos/sismo/reproduccion.json"
              className="underline underline-offset-3"
            >
              Resultados de la simulación sobre SECOP
            </a>{" "}
            · Corte{" "}
            <time dateTime={datos.corteDatos} className="font-mono">
              {datos.corteDatos}
            </time>
          </p>
        </>
      ) : (
        <p className="ficha-tonal text-[12px] leading-[1.45] text-tinta-suave">
          La simulación de este corte aún no está disponible.
        </p>
      )}
    </section>
  );
}
