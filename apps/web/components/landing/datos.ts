import { estadoCupo } from "@control-vivo/ontology";
import { enlacePublico, type Sismo } from "@/lib/atlas/sismo";
import { puntoMunicipio } from "@/lib/atlas/territorio";
import {
  formatearCop,
  formatearPorcentaje,
  proporcionBps,
} from "@/lib/formato";
import { enlaceVista, type VistaCiudadana } from "@/lib/vista";

// Lista cerrada de datos que pueden salir del servidor. Ni los contratos
// originales ni sus proveedores se envían al componente de cliente.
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
    return [
      {
        ...punto,
        nombre: municipio
          .toLocaleLowerCase("es")
          .replace(/(^| )\p{L}/gu, (s) => s.toUpperCase())
          .replace(" De ", " de "),
      },
    ];
  });
  return {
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
    fuente: enlacePublico(fuente.url),
    sedes,
  };
}
export type Corte = ReturnType<typeof resumirCorte>;

// Ensayo local, sin escrituras. Usamos un aporte vigente y un rubro que
// quedaría por encima del tope. Si no existen mostramos solo la regla.
export function ensayarRetiro(datos?: VistaCiudadana) {
  if (!datos) return null;
  const { tablero, vista } = datos;
  const total = BigInt(tablero.totalComprometidoCop);
  const aportes = vista.opciones.aportantes
    .map((a) => BigInt(a.comprometidoCop))
    .filter((a) => a > 0n && a < total)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const pesos = (n: bigint) => formatearCop(n.toString());
  for (const aporte of aportes) {
    for (const r of tablero.rubros) {
      if (r.congelado || r.esReserva) continue;
      const saldo = {
        topeBps: r.topeBps,
        apartadaCop: BigInt(r.apartadaCop),
        contratadaCop: BigInt(r.contratadaCop),
        pagadaCop: BigInt(r.pagadaCop),
      };
      const despues = estadoCupo(total - aporte, saldo);
      if (!despues.congelado) continue;
      return {
        rubro: r.nombre,
        corte: new Intl.DateTimeFormat("es-CO", {
          timeZone: "America/Bogota",
          dateStyle: "medium",
        }).format(new Date(tablero.actualizadoEn)),
        porcentaje: formatearPorcentaje(r.topeBps),
        total: pesos(total),
        retiro: pesos(aporte),
        nuevoTotal: pesos(total - aporte),
        tope: formatearCop(r.topeCop),
        nuevoTope: pesos(despues.topeCop),
        usado: pesos(despues.usadoCop),
        faltante: pesos(despues.sinRespaldoCop),
        proporcion:
          proporcionBps(despues.topeCop.toString(), r.topeCop) / 10000,
        uso: proporcionBps(despues.usadoCop.toString(), r.topeCop) / 10000,
      };
    }
  }
  return null;
}
export type Retiro = ReturnType<typeof ensayarRetiro>;

export function consultarAlojamiento(datos?: VistaCiudadana) {
  const compra = datos?.compras.find(
    (c) => c.rubroNombre === "Alojamiento temporal" && c.aprobada,
  );
  if (!compra)
    return {
      enlace: "/vista",
      respuesta:
        "En la Vista Ciudadana puede consultar si ya hay contrato y si se registró la entrega.",
    };
  return {
    enlace: enlaceVista(
      { rubro: compra.rubroClave, compra: compra.compraId },
      `compra-${compra.compraId}`,
    ),
    respuesta: compra.entrega
      ? "Ya hay un recibido. La Vista Ciudadana muestra cuánto se entregó y cuánto se esperaba."
      : "Ya hay contrato. La entrega aún no está registrada y la publicación no confirma una fecha.",
  };
}
