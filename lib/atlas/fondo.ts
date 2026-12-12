import { sumarCop } from "@/lib/formato";
import type { fondos, Paso } from "./fondos";
import type { LecturaFondo } from "./sismo";

const clave = (p: { origen: string; destino: string }) =>
  JSON.stringify([p.origen, p.destino]);

// Un aporte al fondo común no identifica un pago concreto. Para este grafo
// solo se destacan conexiones dirigidas, sin inferir contratos individuales.
export function conexiones(pasos: Paso[], seleccion: string) {
  const visibles = new Set([seleccion]);
  const rutas = new Set<Paso>();
  for (const direccion of ["origen", "destino"] as const) {
    const pendientes = new Set([seleccion]);
    for (const id of pendientes) {
      for (const p of pasos) {
        if (p[direccion] !== id) continue;
        const vecino = direccion === "origen" ? p.destino : p.origen;
        rutas.add(p);
        pendientes.add(vecino);
        visibles.add(vecino);
      }
    }
  }
  return { visibles, rutas };
}
export function redFondo(
  datos: LecturaFondo,
  anterior?: LecturaFondo,
): ReturnType<typeof fondos> {
  const previos = new Map(anterior?.enlaces.map((e) => [clave(e), e.valorCop]));
  const pasos = datos.enlaces.map((e) => ({
    ...e,
    ids: new Set<string>(),
    pagadoCop: "0",
    cambio:
      !!anterior &&
      anterior.ultimoEvento !== datos.ultimoEvento &&
      previos.get(clave(e)) !== e.valorCop,
  }));
  return { nodos: datos.nodos, pasos, porNodo: new Map() };
}
export function comprometido(datos: LecturaFondo) {
  return sumarCop(
    ...datos.nodos
      .filter((n) => n.capa === datos.capas[0])
      .map((n) => n.valorCop),
  );
}
