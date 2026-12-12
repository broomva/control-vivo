import { formatearCop } from "@/lib/formato";
export function TablaEnlaces({
  filas,
  titulo,
}: {
  titulo: string;
  filas: { desde: string; hasta: string; monto: string; cantidad?: number }[];
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th>Origen</th>
            <th>Destino</th>
            <th>Pesos colombianos</th>
            <th>Registros</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={`${f.desde}-${f.hasta}-${i}`}>
              <td>{f.desde}</td>
              <td>{f.hasta}</td>
              <td>{formatearCop(f.monto)}</td>
              <td>{f.cantidad ?? "No aplica"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
