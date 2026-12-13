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
    <ul className="vc-alertas-lista" aria-label={etiqueta}>
      {filas.map(({ nombre, cantidad, nivel }) => (
        <li key={JSON.stringify([nombre, nivel])}>
          <div>
            <span>
              {nombre}
              {nivel && <small>{nivel}</small>}
            </span>
            <strong>{cantidad}</strong>
          </div>
          <Barra proporcion={(cantidad / maximo) * 10000} />
        </li>
      ))}
    </ul>
  ) : (
    <p className="vc-nota">El corte registra cero alertas en este grupo.</p>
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
    <section id="revision" aria-labelledby="vc-revision">
      <header className="vc-encabezado">
        <h2 id="vc-revision">Alertas para revisión</h2>
        <p>
          La simulación aplica las reglas de Control Vivo al corte de SECOP. En
          entidades públicas, Control Vivo levanta alertas para que la entidad o
          el órgano competente actúe.
        </p>
      </header>
      {datos ? (
        <>
          <div className="vc-rankings">
            <figure
              className="vc-panel vc-alertas"
              aria-labelledby="vc-alertas-contratacion"
            >
              <figcaption className="vc-encabezado">
                <h3 id="vc-alertas-contratacion">
                  Contratación por tipo de alerta
                </h3>
                <p>El resumen de contratación publica frecuencias por tipo.</p>
              </figcaption>
              <BarrasAlertas
                filas={contratacion}
                etiqueta="Tipos de alerta en contratación"
              />
            </figure>
            <figure
              className="vc-panel vc-alertas"
              aria-labelledby="vc-alertas-facturas"
            >
              <figcaption className="vc-encabezado">
                <h3 id="vc-alertas-facturas">Alertas en facturas y pagos</h3>
                {facturacion && (
                  <p>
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
                  <h4>Distribución por nivel</h4>
                  <BarrasAlertas
                    filas={porNivel}
                    etiqueta="Alertas de facturas y pagos por nivel"
                  />
                </>
              ) : (
                <p className="vc-nota">
                  El corte carece de un resumen de alertas para facturas y
                  pagos.
                </p>
              )}
            </figure>
          </div>
          <p className="vc-nota vc-alertas-fuente">
            Fuente{" "}
            <a href="/datos/sismo/reproduccion.json">
              Resultados de la simulación sobre SECOP
            </a>{" "}
            · Corte {datos.corteDatos}
          </p>
        </>
      ) : (
        <p className="vc-panel vc-nota">
          La simulación de este corte aún no está disponible.
        </p>
      )}
    </section>
  );
}
