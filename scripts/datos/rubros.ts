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

// Solo destinos con actividades compatibles en AFINIDADES. LOGISTICA cubre
// transporte, almacenamiento y correo, no consultoría ni gestión general.
// El CIIU del proveedor nunca decide el rubro contra el cual se lo evalúa.
const POR_PREFIJO: Record<string, Destino> = {
  "831015": "AGUA",
  "931316": "ALIMENTACION",
  "9010": "ALIMENTACION",
  "9011": "ALOJAMIENTO",
  "721110": "ALOJAMIENTO",
  "721410": "VIAS",
  "721411": "VIAS",
  "721415": "ESCOMBROS",
  "42": "SALUD",
  "50": "ALIMENTACION",
  "56": "AYUDA_NO_ALIMENTARIA",
  "76": "ESCOMBROS",
  "78": "LOGISTICA",
  "83": "SERVICIOS",
  "85": "SALUD",
  "86": "EDUCACION",
};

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
  return tipoContrato === "Arrendamiento de inmuebles"
    ? "ALOJAMIENTO"
    : "SIN_MAPEO";
}

const NOMBRES_PUBLICOS = new Map<string, string>([
  ...PERFIL.map(([codigo, nombre]) => [codigo, nombre] as const),
  ["SIN_MAPEO", "sin rubro identificable"],
]);

const NOMBRES_PUBLICOS_SET = new Set(NOMBRES_PUBLICOS.values());

export function nombrePublicoRubro(codigoONombre: string): string {
  if (NOMBRES_PUBLICOS_SET.has(codigoONombre)) return codigoONombre;
  return NOMBRES_PUBLICOS.get(codigoONombre) ?? "sin rubro identificable";
}
