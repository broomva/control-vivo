import type { LecturaFondo } from "../sismo";

export const fondoPrueba: LecturaFondo = {
  actualizadoEn: "2026-12-12T14:32:00Z",
  ultimoEvento: "9",
  capas: ["aportante", "fondo", "rubro", "proveedor", "etapa"],
  nodos: [
    {
      id: "a",
      capa: "aportante",
      etiqueta: "Aporte ficticio",
      valorCop: "100",
    },
    { id: "f", capa: "fondo", etiqueta: "Fondo ficticio", valorCop: "100" },
    { id: "r", capa: "rubro", etiqueta: "Agua", valorCop: "100" },
    {
      id: "p",
      capa: "proveedor",
      etiqueta: "Personas naturales",
      valorCop: "100",
    },
    { id: "etapa:pagado", capa: "etapa", etiqueta: "Pagado", valorCop: "40" },
    {
      id: "etapa:facturado",
      capa: "etapa",
      etiqueta: "Facturado",
      valorCop: "60",
    },
  ],
  enlaces: [
    { origen: "a", destino: "f", valorCop: "100", contratos: 1 },
    { origen: "f", destino: "r", valorCop: "100", contratos: 1 },
    { origen: "r", destino: "p", valorCop: "100", contratos: 1 },
    { origen: "p", destino: "etapa:pagado", valorCop: "40", contratos: 1 },
    { origen: "p", destino: "etapa:facturado", valorCop: "60", contratos: 1 },
  ],
};
