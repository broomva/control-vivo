import { sumarCop } from "@/lib/formato";
import type { fondos, Paso } from "./fondos";
import type {
  ContratoSecop,
  Evaluacion,
  NodoFondo,
  Reproduccion,
} from "./sismo";

const etiquetas: Record<string, string> = {
  permitido: "Permitido",
  revision: "Revisión humana",
  bloqueado: "Bloqueo simulado",
  no_evaluado: "Sin evaluar",
};
export function decisionDe(e: Evaluacion) {
  return Object.hasOwn(etiquetas, e.decision) ? e.decision : "no_evaluado";
}
export function descripcion(e: Evaluacion) {
  return etiquetas[decisionDe(e)];
}
export function mismoCorte(
  r: Reproduccion,
  corte: string,
  contratos: ContratoSecop[],
) {
  const ids = new Set(r.contratos.map((c) => c.id));
  return (
    r.corteDatos === corte &&
    ids.size === contratos.length &&
    r.contratos.length === ids.size &&
    contratos.every((c) => ids.has(c.id))
  );
}
// La reproducción clasifica el contrato entero. Nunca reparte la decisión
// entre sus pagos ni altera los importes observados en el corte.
export function conDecisiones(
  red: ReturnType<typeof fondos>,
  contratos: ContratoSecop[],
  r: Reproduccion,
) {
  const porNodo = new Map(red.porNodo);
  const tipos = new Map<string, string>();
  for (const n of red.nodos)
    if (n.capa === "tipo") {
      for (const id of porNodo.get(n.id) ?? []) tipos.set(id, n.id);
    }
  const nodos = red.nodos.filter((n) => n.capa !== "estado");
  const estados = new Set(
    red.nodos.filter((n) => n.capa === "estado").map((n) => n.id),
  );
  const pasos = red.pasos.filter((p) => !estados.has(p.destino));
  const evaluaciones = new Map(r.contratos.map((e) => [e.id, e]));
  const decisiones = new Map<string, NodoFondo>();
  const enlaces = new Map<string, Paso>();
  for (const c of contratos) {
    const evaluacion = evaluaciones.get(c.id);
    const origen = tipos.get(c.id);
    if (!evaluacion || !origen) continue;
    const destino = `decision:${decisionDe(evaluacion)}`;
    const nodo = decisiones.get(destino) ?? {
      capa: "decision",
      id: destino,
      etiqueta: descripcion(evaluacion),
      valorCop: "0",
    };
    nodo.valorCop = sumarCop(nodo.valorCop, c.valorCop);
    decisiones.set(destino, nodo);
    const ids = porNodo.get(destino) ?? new Set<string>();
    ids.add(c.id);
    porNodo.set(destino, ids);
    const clave = JSON.stringify([origen, destino]);
    const paso = enlaces.get(clave) ?? {
      origen,
      destino,
      valorCop: "0",
      pagadoCop: "0",
      contratos: 0,
      ids: new Set<string>(),
    };
    paso.valorCop = sumarCop(paso.valorCop, c.valorCop);
    paso.pagadoCop = sumarCop(paso.pagadoCop, c.pagadoCop);
    paso.ids.add(c.id);
    paso.contratos = paso.ids.size;
    enlaces.set(clave, paso);
  }
  return {
    nodos: [...nodos, ...decisiones.values()],
    pasos: [...pasos, ...enlaces.values()],
    porNodo,
  };
}
