import type { CoberturaDeLaMeta } from "@/lib/atlas/meta-del-reto";

/**
 * La meta del reto («Porcentaje del gasto asociado a un proveedor validado,
 * un rubro aprobado, una factura y un recibido») no se puede medir sobre los
 * registros públicos: la cobertura de facturas y entregas con identificador
 * de contrato es parcial, una fecha de entrega publicada no certifica un
 * recibido y la factura publicada no se puede verificar. Los conteos vienen
 * de los archivos del corte (`leerCoberturaDeLaMeta`).
 */
export function SinMedidaDelReto({
  cobertura,
}: {
  cobertura: CoberturaDeLaMeta;
}) {
  const { contratos, conFactura, conEntrega, conAmbas } = cobertura;
  return (
    <p className="fuentes">
      Aquí no se puede medir qué parte del gasto tiene proveedor validado, rubro
      aprobado, factura y recibido (el reto lo reporta como «No se mide»). De{" "}
      {contratos} contratos, el corte publica facturas con identificador de
      contrato para {conFactura} y registros de ejecución para {conEntrega};{" "}
      {conAmbas} tienen ambos. Una fecha de entrega publicada no certifica el
      recibo a satisfacción, y el CUFE de las facturas no se verificó ante la
      DIAN.{" "}
      <a href="/vista#vista">
        Se mide en la Vista ciudadana, sobre la emergencia de demostración
      </a>
      .
    </p>
  );
}
