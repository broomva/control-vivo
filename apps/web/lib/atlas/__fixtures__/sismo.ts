import { sumarCop } from "@/lib/formato";
import { fondos, semanaIso } from "../fondos";
import type { ContratoSecop, RedFondos, Sismo } from "../sismo";

const sedes = [
  ["76001", "Cali", "Valle del Cauca", "Fondo Río Claro", "Territorial"],
  ["66001", "Pereira", "Risaralda", "Agencia Nube Alta", "Nacional"],
  ["27660", "San José del Palmar", "Chocó", "Unidad Río Verde", "Territorial"],
  ["17001", "Manizales", "Caldas", "Fondo Bosque Azul", "Territorial"],
  ["63001", "Armenia", "Quindío", "Unidad Loma Clara", "Nacional"],
];
const empresas = ["Obras Nube Azul", "Vías del Robledal", "Logística Amanecer"];
const modalidades = [
  "Contratación directa",
  "Selección abreviada",
  "Licitación pública",
];
const tipos = ["Obra", "Prestación de servicios", "Suministro"];
const origenes = ["pgn", "sgp", "propiosTerritoriales", "sin_desagregar"];
const nombres = ["PGN", "SGP", "Recursos territoriales", "Sin desagregar"];
const url = "https://www.datos.gov.co/d/jbjy-vk9h";
type Completo = ContratoSecop & { pagadoCop: string; facturadoCop: string };
const contratos: Completo[] = [
  [0, 0, 0, 0, 0, 740, 190, 130],
  [1, 1, 0, 0, 0, 540, 480, 310],
  [2, 2, 1, 1, 1, 230, 50, 0],
  [3, 0, 0, 1, 2, 180, 120, 110],
  [4, 1, 2, 2, 0, 300, 300, 150],
  [0, 2, 1, 2, 2, 120, 90, 70],
  [1, 3, 0, 1, 3, 90, 20, 10],
  [2, 0, 2, 0, 1, 280, 140, 0],
  [3, 1, 0, 0, 3, 160, 0, 0],
  [0, 0, 0, 1, 2, 460, 180, 40],
].map(([s, p, m, t, f, v, b, a], i) => {
  const [divipola, municipio, departamento, nombre, orden] = sedes[s];
  const cop = (n: number) => String(BigInt(n) * 1000000n);
  return {
    id: `muestra-${i}`,
    url,
    firmadoEn: new Date(Date.UTC(2026, 7, 10 + i * 7)).toISOString(),
    entidad: {
      nit: `entidad-${s}`,
      nombre,
      orden,
      departamento,
      municipio,
      divipola,
    },
    proveedor: {
      tipo: p === 3 ? "natural" : "juridica",
      nombre: empresas[p] ?? null,
      id: `empresa-${p}`,
    },
    modalidad: modalidades[m],
    justificacion: "Muestra",
    tipoContrato: tipos[t],
    unspsc: "",
    objeto: "Atención de emergencia · muestra ficticia",
    valorCop: cop(v),
    facturadoCop: cop(b),
    pagadoCop: cop(a),
    fuentes: {
      pgn: f === 0 ? cop(v) : "0",
      sgp: f === 1 ? cop(v) : "0",
      sgr: "0",
      propiosTerritoriales: f === 2 ? cop(v) : "0",
      credito: "0",
      propios: "0",
    },
  };
});
function totales(filas: Completo[]) {
  return {
    contratos: filas.length,
    valorCop: sumarCop(...filas.map((c) => c.valorCop)),
    pagadoCop: sumarCop(...filas.map((c) => c.pagadoCop)),
    facturadoCop: sumarCop(...filas.map((c) => c.facturadoCop)),
  };
}
const datos = {
  fuente: nombres,
  orden: [...new Set(sedes.map((s) => s[4]))],
  entidad: sedes.map((s) => s[3]),
  modalidad: modalidades,
  tipo: tipos,
  estado: ["Pagado", "Facturado sin pagar", "Sin facturar"],
};
const capas = Object.keys(datos) as (keyof typeof datos)[];
const red: RedFondos = {
  capas,
  nodos: capas.flatMap((capa) =>
    datos[capa].map((etiqueta, i) => ({
      id: `${capa}:${capa === "fuente" ? origenes[i] : etiqueta}`,
      capa,
      etiqueta,
      valorCop: "0",
    })),
  ),
  enlaces: [],
};
const { nodos, pasos } = fondos(red, contratos, false);
const corteDatos = contratos.at(-1)?.firmadoEn ?? "";
export const muestra: Sismo = {
  meta: {
    extraidoEn: corteDatos,
    corteDatos,
    filtro: "Muestra ficticia",
    fuentes: [
      {
        id: "jbjy-vk9h",
        nombre: "SECOP II · Contratos electrónicos",
        publicador: "Colombia Compra Eficiente",
        url,
        filas: contratos.length,
      },
      {
        id: "qmzu-gj57",
        nombre: "SECOP II · Proveedores registrados",
        publicador: "Colombia Compra Eficiente",
        url: "https://www.datos.gov.co/d/qmzu-gj57",
        filas: empresas.length,
      },
    ],
    totales: {
      ...totales(contratos),
      entidades: sedes.length,
      municipios: sedes.length,
      proveedoresJuridicos: empresas.length,
      contratosPersonaNatural: contratos.filter(
        (c) => c.proveedor.tipo === "natural",
      ).length,
    },
    advertencias: [],
  },
  contratos,
  flujo: {
    capas,
    nodos,
    enlaces: pasos.map(({ origen, destino, valorCop, contratos }) => ({
      origen,
      destino,
      valorCop,
      contratos,
    })),
  },
  semanas: contratos.map((c) => ({
    semana: semanaIso(c.firmadoEn),
    valorCop: c.valorCop,
    pagadoCop: c.pagadoCop,
  })),
  territorio: sedes.map(([divipola, municipio, departamento]) => {
    const filas = contratos.filter((c) => c.entidad.divipola === divipola);
    return {
      divipola,
      municipio,
      departamento,
      ...totales(filas),
      entidades: new Set(filas.map((c) => c.entidad.nit)).size,
      proveedores: new Set(filas.map((c) => c.proveedor.id)).size,
    };
  }),
  proveedores: empresas.map((nombre, i) => {
    const nit = `empresa-${i}`;
    return {
      nit,
      nombre,
      ...totales(contratos.filter((c) => c.proveedor.id === nit)),
      secopRegistradoEn: null,
      ruesMatriculadoEn: null,
      ciiu: null,
      estadoMatricula: null,
      ultimoAnoRenovado: null,
      senales:
        i === 0
          ? [
              {
                codigo: "REGISTRO_SECOP_POSTERIOR",
                detalle: "Se registró en SECOP II después del sismo.",
              },
            ]
          : [],
    };
  }),
};
