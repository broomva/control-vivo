import coordenadas from "@/public/geo/municipios.json";
export function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
}
// El punto de la emergencia ficticia es ilustrativo.
export const municipios: Record<string, [number, number]> = {
  "san rafael del rio demo": [-74.63, 8.81],
  monteria: [-75.88, 8.75],
  lorica: [-75.81, 9.24],
  tierralta: [-76.06, 8.17],
  ayapel: [-75.14, 8.31],
  cerete: [-75.79, 8.88],
  bogota: [-74.07, 4.71],
  quibdo: [-76.66, 5.69],
  mocoa: [-76.65, 1.15],
  medellin: [-75.58, 6.25],
  cartagena: [-75.5, 10.4],
  barranquilla: [-74.78, 10.98],
  cali: [-76.52, 3.45],
};
export function ubicacion(nombre: string) {
  const punto = municipios[normalizar(nombre)];
  if (!Array.isArray(punto)) return;
  const [lon, lat] = punto;
  return { x: (lon + 82) * 30, y: (14 - lat) * 30 };
}

export function puntoMunicipio(codigo: string) {
  const par = (coordenadas as Record<string, number[]>)[codigo];
  if (!Array.isArray(par)) return;
  return { x: (par[0] + 82) * 30, y: (14 - par[1]) * 30 };
}
export function fuenteSenal(codigo: string) {
  switch (codigo) {
    case "REGISTRO_SECOP_POSTERIOR":
      return ["qmzu-gj57"];
    case "SANCION_PREVIA":
      return ["4n4q-k399"];
    case "ACTIVIDAD_DISTINTA":
    case "EMPRESA_RECIENTE":
      return ["c82u-588k", "jbjy-vk9h"];
    default:
      return ["c82u-588k"];
  }
}
