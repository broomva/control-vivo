import { sumarCop } from "@/lib/formato";
import type { fondos, Paso } from "./fondos";
import type {
  ContratoSecop,
  Evaluacion,
  Fuente,
  NodoFondo,
  Reproduccion,
} from "./sismo";
import { conPago } from "./sismo";

const etiquetas: Record<string, string> = {
  permitido: "Permitido",
  revision: "Revisión humana",
  bloqueado: "Bloqueo simulado",
  no_evaluado: "Sin evaluar",
};
function decisionDe(e: Evaluacion) {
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
    if (!evaluacion) continue;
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
    // Las decisiones cuentan contratos, incluso cuando no hay pesos que dibujar.
    if (!origen || BigInt(c.valorCop) === 0n) continue;
    const clave = JSON.stringify([origen, destino]);
    const paso: Paso = enlaces.get(clave) ?? {
      origen,
      destino,
      valorCop: "0",
      pagadoCop: "0",
      contratos: 0,
      ids: new Set<string>(),
    };
    paso.valorCop = sumarCop(paso.valorCop, c.valorCop);
    paso.pagadoCop =
      paso.pagadoCop === null || !conPago(c)
        ? null
        : sumarCop(paso.pagadoCop, c.pagadoCop);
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

const rubros = new Map(
  Object.entries({
    AGUA: "Agua y saneamiento",
    ALIMENTACION: "Alimentación",
    SALUD: "Salud",
    AYUDA_NO_ALIMENTARIA: "Ayuda humanitaria no alimentaria",
    ALOJAMIENTO: "Alojamiento temporal",
    ESCOMBROS: "Remoción de escombros y demoliciones",
    VIAS: "Vías y transporte",
    SERVICIOS: "Servicios públicos y energía",
    EDUCACION: "Educación",
    LOGISTICA: "Logística y operación",
    RESERVA: "Reserva",
    SIN_MAPEO: "sin rubro identificable",
  }),
);
const nombresRubroPublicos = new Set(rubros.values());
const rubrosConocidos = new Set(
  [...rubros.entries()].filter(([codigo]) => codigo !== "SIN_MAPEO").flat(),
);
export function esRubroConocido(
  valor: string | null | undefined,
): valor is string {
  return Boolean(valor && rubrosConocidos.has(valor));
}
export function nombreRubro(codigo: string | null) {
  if (!codigo) return "sin rubro identificable";
  if (nombresRubroPublicos.has(codigo)) return codigo;
  return rubros.get(codigo) ?? "sin rubro identificable";
}
const motivos = new Map(
  Object.entries({
    PERSONA_NATURAL: "La regla exige un registro mercantil empresarial.",
    MONTO_CERO: "El valor registrado es cero.",
    REGISTRO_INCOMPLETO:
      "Faltan datos públicos de matrícula o actividad para aplicar las reglas.",
    SIN_MAPEO: "No se pudo identificar el rubro con la información publicada.",
  }),
);
const reglas = new Map(
  Object.entries({
    PROVEEDOR_EN_REVISION:
      "La simulación necesita información de representantes y beneficiarios finales que el corte no publica.",
    PROVEEDOR_ACTIVIDAD_AJENA:
      "La regla pide revisar la correspondencia entre la actividad registrada y el objeto del contrato.",
    CUPO_EXCEDIDO:
      "La asignación superaría el cupo disponible del rubro en la simulación.",
    PROVEEDOR_SOBRE_MAXIMO:
      "El monto acumulado superaría el máximo por proveedor de la simulación.",
    RUBRO_CONGELADO:
      "La regla suspendería nuevas asignaciones al rubro mientras se ajusta su cupo.",
    PROVEEDOR_NO_HABILITADO:
      "La regla requiere completar la habilitación simulada antes de asignar recursos.",
    PROVEEDOR_LISTA_RESTRICTIVA:
      "La regla requiere verificar las listas aplicables antes de asignar recursos.",
    ASIGNACION_A_RESERVA:
      "La regla impide asignar recursos directamente a la reserva.",
    PRECIO_SIN_COMPARAR:
      "La simulación requiere cantidades y precios unitarios para comparar el precio.",
    PRECIO_SOBRE_REFERENCIA:
      "La regla pide revisar el monto frente al precio de referencia de la simulación.",
    SIN_EXPERIENCIA:
      "La regla requiere verificar la experiencia previa disponible en el corte.",
  }),
);
export function explicaciones(e: Evaluacion, r: Reproduccion) {
  if (e.decision === "no_evaluado")
    return [
      motivos.get(e.motivo) ?? "El corte no permite evaluar este contrato.",
    ];
  return e.alertas.map((codigo) => explicacionDeAlerta(codigo, r));
}

export function explicacionDeAlerta(codigo: string, r: Reproduccion) {
  const origen = r.porAlerta.find((a) => a.codigo === codigo)?.origen;
  const texto =
    reglas.get(codigo) ?? "La simulación requiere una comprobación adicional.";
  return origen === "dato_no_publico" ||
    codigo === "PROVEEDOR_EN_REVISION" ||
    codigo === "PRECIO_SIN_COMPARAR"
    ? `sin dato público · ${texto}`
    : texto;
}

// Las referencias técnicas quedan en el enlace a la fuente, fuera de la
// explicación. Se conservan fechas, importes y salvedades del registro.
export function textoPublico(texto: string, fuentes: Fuente[] = []) {
  // La referencia solo se sustituye si el catálogo la identifica.
  const nombres = new Map(fuentes.map((f) => [f.id, f.nombre]));
  for (const { id } of fuentes) {
    texto = texto.replaceAll(` (${id})`, "");
  }
  return texto
    .replace(/[\w-]+/g, (palabra) => nombres.get(palabra) ?? palabra)
    .replace(/\btipodocproveedor\b/gi, "tipo de documento del proveedor")
    .replace(/\s*\(null\)/gi, "")
    .replace(/\bnull\b/gi, "sin información")
    .replace(
      /El campo objeto se omite por defecto/gi,
      "Se omite el objeto del contrato",
    )
    .replace(/\s*·?\s*vía Croma\b/gi, "")
    .replace(/Los valores nulos indican que/gi, "«Sin dato» indica que")
    .trim();
}

export function limiteLegible(texto: string) {
  if (/motorCommit|bun run/.test(texto))
    return "Los resultados corresponden a las reglas vigentes al hacer la simulación. Si cambian las reglas, hay que repetir el ejercicio.";
  if (texto.includes("now()"))
    return "La antigüedad y el plazo de inscripción se calcularon a la fecha de la simulación, sin reconstruir la fecha de cada decisión. La fecha de matrícula se usó como aproximación a la de constitución.";
  const limite = textoPublico(texto).replace(
    /\b[A-Z]+(?:_[A-Z]+)+\b/g,
    (codigo) => {
      if (codigo === "PROVEEDOR_ACTIVIDAD_AJENA")
        return "La regla de correspondencia de actividad";
      if (codigo === "SIN_MAPEO") return "Sin rubro identificable";
      return rubros.get(codigo) ?? "La regla de la simulación";
    },
  );
  if (/\w_\w|[a-z][A-Z]|\w+\(|\w+:\w+|`/.test(limite))
    return "Este resultado depende de las reglas y los datos disponibles al hacer la simulación.";
  return limite;
}
