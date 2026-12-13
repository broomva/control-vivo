import type { Tipo } from "@/lib/grafo/modelo";

const trazos = {
  fuente: "M3 7 12 3 21 7 12 11 3 7ZM3 12l9 4 9-4M3 17l9 4 9-4",
  entidad: "M2 9h20L12 3 2 9ZM5 12v6m5-6v6m4-6v6m5-6v6M2 21h20",
  contrato: "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h4",
  municipio:
    "M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  rubro: "M3 4h7l2 3h9v13H3zM3 10h18",
  proveedor: "M3 21h18M5 21V4h10v17m0-12h5v12M8 8h4m-4 4h4m-4 4h4",
  factura: "M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM9 10h6m-6 4h4",
  recibido: "M4 7l8-4 8 4v10l-8 4-8-4V7zm0 0 8 4 8-4m-8 4v10",
  pago: "M2 5h20v14H2zM2 9h20M6 14h3m4 0 2 2 4-4",
  siguiente: "M9 5l7 7-7 7",
  anterior: "M15 5l-7 7 7 7",
  cerrar: "M6 6l12 12M6 18 18 6",
  buscar: "M18 10A7 7 0 1 1 4 10a7 7 0 0 1 14 0Zm-2 5 5 6",
  ruta: "M6 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4Zm2-2h8a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h12m-3-3 3 3-3 3",
  salir: "M5 19 19 5M7 5h12v12",
} satisfies Record<
  Tipo | "anterior" | "siguiente" | "cerrar" | "buscar" | "ruta" | "salir",
  string
>;
export function Icono({ tipo }: { tipo: keyof typeof trazos }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={trazos[tipo]} />
    </svg>
  );
}
