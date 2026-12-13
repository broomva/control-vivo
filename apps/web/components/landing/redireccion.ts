import { redirect } from "next/navigation";
import { PARAMETROS } from "@/lib/vista";

// No normalizar la selección aquí. Vista interpreta los valores, incluso
// vacíos o repetidos. Una URL de campaña sin filtros sigue en la portada.
export function conservarVista(
  query: Record<string, string | string[] | undefined>,
) {
  if (!PARAMETROS.some((clave) => Object.hasOwn(query, clave))) return;
  const destino = new URLSearchParams();
  for (const [clave, valor] of Object.entries(query)) {
    if (valor === undefined) continue;
    for (const v of Array.isArray(valor) ? valor : [valor])
      destino.append(clave, v);
  }
  redirect(`/vista?${destino}`);
}
