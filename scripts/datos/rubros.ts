import type { ContratoInstantanea } from "./transformar";

// El script de semilla también escribe en el espacio demo al importarse.
// Reproducimos únicamente sus datos para rubro.crear y topes.definir.
export const PERFIL = [
  ["AGUA", "Agua y saneamiento", "Vida y salud", 1, 1000, 1500],
  ["ALIMENTACION", "Alimentación", "Vida y salud", 1, 1000, 1500],
  ["SALUD", "Salud", "Vida y salud", 1, 1000, 1500],
  [
    "AYUDA_NO_ALIMENTARIA",
    "Ayuda humanitaria no alimentaria",
    "Atención humanitaria",
    2,
    0,
    800,
  ],
  ["ALOJAMIENTO", "Alojamiento temporal", "Atención humanitaria", 2, 0, 1000],
  [
    "ESCOMBROS",
    "Remoción de escombros y demoliciones",
    "Recuperación",
    3,
    0,
    800,
  ],
  ["VIAS", "Vías y transporte", "Recuperación", 3, 0, 800],
  ["SERVICIOS", "Servicios públicos y energía", "Recuperación", 3, 0, 700],
  ["EDUCACION", "Educación", "Comunidad", 4, 0, 400],
  ["LOGISTICA", "Logística y operación", "Operación", 5, 0, 500],
  ["RESERVA", "Reserva", "Operación", 6, 0, 500],
] as const;

type Destino = Exclude<(typeof PERFIL)[number][0], "RESERVA">;

// Primero la clase o familia cuando el segmento agrupa destinos distintos.
const POR_PREFIJO: Record<string, Destino> = {
  "831015": "AGUA",
  "931316": "ALIMENTACION",
  "9010": "ALIMENTACION",
  "9011": "ALOJAMIENTO",
  "721110": "ALOJAMIENTO",
  "721214": "EDUCACION",
  "721410": "VIAS",
  "721411": "VIAS",
  "721415": "ESCOMBROS",
  "721417": "ESCOMBROS",
  "15": "LOGISTICA",
  "22": "ESCOMBROS",
  "26": "SERVICIOS",
  "27": "LOGISTICA",
  "30": "AYUDA_NO_ALIMENTARIA",
  "31": "AYUDA_NO_ALIMENTARIA",
  "39": "SERVICIOS",
  "42": "SALUD",
  "43": "LOGISTICA",
  "50": "ALIMENTACION",
  "56": "AYUDA_NO_ALIMENTARIA",
  "76": "ESCOMBROS",
  "78": "VIAS",
  "80": "LOGISTICA",
  "81": "LOGISTICA",
  "82": "LOGISTICA",
  "83": "SERVICIOS",
  "84": "LOGISTICA",
  "85": "SALUD",
  "86": "EDUCACION",
};

const POR_TIPO = new Map<string, Destino>([
  ["Arrendamiento de inmuebles", "ALOJAMIENTO"],
  ["Arrendamiento de muebles", "LOGISTICA"],
  ["Consultoría", "LOGISTICA"],
]);

export function rubroDe({
  unspsc,
  tipoContrato,
}: Pick<ContratoInstantanea, "unspsc" | "tipoContrato">) {
  const codigo = /^(?:V\d+\.)?(\d{6,8})$/.exec(unspsc.trim())?.[1];
  if (codigo) {
    for (const longitud of [6, 4, 2]) {
      const rubro = POR_PREFIJO[codigo.slice(0, longitud)];
      if (rubro) return rubro;
    }
  }
  return POR_TIPO.get(tipoContrato) ?? "SIN_MAPEO";
}
