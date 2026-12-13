/**
 * La meta del reto («Porcentaje del gasto asociado a un proveedor validado,
 * un rubro aprobado, una factura y un recibido») no se puede medir sobre los
 * registros públicos reales: los contratos no comparten un identificador con
 * sus facturas y recibidos. Se mide en la Vista ciudadana, sobre la
 * emergencia de demostración.
 */
export const SIN_MEDIDA_DEL_RETO =
  "En estos registros públicos no se puede medir qué parte del gasto tiene proveedor validado, rubro aprobado, factura y recibido: los contratos no tienen un identificador común con sus facturas y recibidos (el reto lo reporta como «No se mide»).";

export function SinMedidaDelReto() {
  return (
    <p className="fuentes">
      {SIN_MEDIDA_DEL_RETO}{" "}
      <a href="/#vista">
        Se mide en la Vista ciudadana, sobre la emergencia de demostración
      </a>
      .
    </p>
  );
}
