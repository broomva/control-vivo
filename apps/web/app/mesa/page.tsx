import { leerTablero } from "@control-vivo/kernel";
import { Refrescar } from "@/components/refrescar";
import { CabeceraTotal, ListaRubros } from "@/components/tablero";
import { sesionMesa } from "@/lib/mesa";

export default async function TableroMesa() {
  const sesion = await sesionMesa();
  const tablero = await leerTablero(sesion.workspaceId);
  if (!tablero) {
    return (
      <p className="text-tinta-suave">
        El espacio de trabajo de tu usuario no existe.
      </p>
    );
  }
  return (
    <main className="flex flex-col gap-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">
            Cuadre por rubro
          </h1>
          <span className="text-[14px] text-tinta-suave">{tablero.nombre}</span>
        </div>
        <Refrescar leidoEn={tablero.actualizadoEn} />
      </div>
      <CabeceraTotal tablero={tablero} />
      <Leyenda />
      <ListaRubros tablero={tablero} />
    </main>
  );
}

function Leyenda() {
  const items = [
    ["bg-pagada", "Pagada"],
    ["bg-contratada", "Contratada"],
    ["rayado-apartada", "Apartada"],
    ["bg-libre border border-linea", "Disponible hasta el tope"],
    ["rayado-bloqueo", "Sin respaldo (sobre el tope)"],
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-tinta-suave">
      {items.map(([clase, texto]) => (
        <li key={texto} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={`inline-block h-3 w-5 rounded-[3px] ${clase}`}
          />
          {texto}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="inline-block h-3.5 w-[3px] bg-tinta" />
        Tope, cuando un rubro lo excede
      </li>
    </ul>
  );
}
