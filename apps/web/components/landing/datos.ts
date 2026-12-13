import { fondos } from "@/lib/atlas/fondos";
import {
  type ContratoSecop,
  conFactura,
  conPago,
  enlacePublico,
  proveedor,
  type Sismo,
} from "@/lib/atlas/sismo";
import { puntoMunicipio } from "@/lib/atlas/territorio";
import { formatearCop } from "@/lib/formato";

// La selección es por objeto. El nombre se resuelve igual que en Registros
// del Atlas. No se envían documentos ni campos libres al navegador.
function leerAlbergue(datos: Sismo, contratos: ContratoSecop[]) {
  const contrato = contratos.find(
    (c) =>
      /instalaci[oó]n de albergue temporal/i.test(c.objeto ?? "") &&
      enlacePublico(c.url),
  );
  if (!contrato) return null;
  const empresa =
    contrato.proveedor.tipo === "juridica"
      ? datos.proveedores.find((p) => p.nit === contrato.proveedor.id)
      : undefined;
  const registro = datos.meta.fuentes.find((f) => f.id === "c82u-588k");
  const fuentes = fondos(datos.flujo, [contrato], false)
    .nodos.filter((n) => n.capa === "fuente" && BigInt(n.valorCop) > 0n)
    .map((n) => ({ nombre: n.etiqueta, monto: formatearCop(n.valorCop) }));
  return {
    id: contrato.id,
    modalidad: contrato.modalidad,
    justificacion: contrato.justificacion,
    matricula:
      registro && empresa?.estadoMatricula === "ACTIVA"
        ? {
            fuente: ficha(registro.id),
            corte: datos.meta.corteDatos.slice(0, 10),
            sinSenales: empresa.senales.length === 0,
          }
        : null,
    entidad: contrato.entidad.nombre,
    proveedor: proveedor(contrato),
    fecha: contrato.firmadoEn.slice(0, 10),
    enlace: enlacePublico(contrato.url),
    monto: formatearCop(contrato.valorCop),
    facturado: conFactura(contrato)
      ? formatearCop(contrato.facturadoCop)
      : null,
    pagado: conPago(contrato) ? formatearCop(contrato.pagadoCop) : null,
    fuentes,
  };
}

// Señal de registro del conjunto completo, sin asociarla a la compra de albergue.
function leerSenal(datos: Sismo, contratos: ContratoSecop[]) {
  const fuente = datos.meta.fuentes.find((f) => f.id === "qmzu-gj57");
  if (!fuente || !datos.proveedores.length) return null;
  const empresas = new Set(
    contratos
      .filter((c) => c.proveedor.tipo === "juridica")
      .map((c) => c.proveedor.id),
  );
  const registrados = new Set(
    datos.proveedores
      .filter(
        (p) =>
          empresas.has(p.nit) &&
          p.senales.some((s) => s.codigo === "REGISTRO_SECOP_POSTERIOR"),
      )
      .map((p) => p.nit),
  );
  if (!registrados.size) return null;
  return { cantidad: registrados.size, fuente: ficha(fuente.id) };
}

// El catálogo humano y la API de Socrata comparten identificador.
function ficha(id: string) {
  return `https://www.datos.gov.co/d/${encodeURIComponent(id)}`;
}

export function resumirCorte(datos: Sismo | null) {
  if (!datos) return null;
  const contratos = datos.contratos.filter((c) => c.plataforma !== "secop_i");
  const fuente = datos.meta.fuentes.find((f) => f.id === "jbjy-vk9h");
  if (!contratos.length || !fuente) return null;
  const directos = contratos.filter(
    (c) =>
      c.modalidad === "Contratación directa" ||
      c.modalidad === "Contratación Directa (con ofertas)",
  ).length;
  const municipios = new Set(contratos.map((c) => c.entidad.divipola));
  const sedes = datos.territorio.flatMap(({ divipola, municipio }) => {
    const punto = puntoMunicipio(divipola);
    if (!punto || !municipios.has(divipola)) return [];
    return [{ ...punto, nombre: municipio }];
  });
  return {
    albergue: leerAlbergue(datos, contratos),
    senal: leerSenal(datos, contratos),
    cantidad: contratos.length,
    monto: formatearCop(
      contratos.reduce((total, c) => total + BigInt(c.valorCop), 0n).toString(),
    ),
    directa: new Intl.NumberFormat("es-CO", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format((directos * 100) / contratos.length),
    directos,
    corte: datos.meta.corteDatos.slice(0, 10),
    fuente: ficha(fuente.id),
    sedes,
  };
}
export type Corte = ReturnType<typeof resumirCorte>;

export function alcanceSecop(corte: Corte) {
  return corte
    ? `${corte.cantidad} contratos que mencionan «sismo» o «terremoto» en SECOP`
    : "Contratos que mencionan «sismo» o «terremoto» en SECOP";
}

export type Albergue = NonNullable<Corte>["albergue"];
