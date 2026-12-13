import { createHash } from "node:crypto";
import { cobertura, pagosInformados } from "@/lib/atlas/fondos";
import type { Sismo } from "@/lib/atlas/sismo";
import { nombreVisible } from "./indicadores";

const huellas = new WeakMap<Sismo, string>();
const publicos = new WeakMap<Sismo, Sismo>();

export function huellaCorte(datos: Sismo) {
  const previa = huellas.get(datos);
  if (previa) return previa;
  const huella = createHash("sha256")
    .update(
      JSON.stringify([
        datos.meta.corteDatos,
        datos.meta.totales.valorCop,
        datos.flujo,
        datos.contratos,
      ]),
    )
    .digest("hex");
  huellas.set(datos, huella);
  return huella;
}

export function nombresPublicos(datos: Sismo): Sismo {
  const previo = publicos.get(datos);
  if (previo) return previo;
  const resultado: Sismo = {
    ...datos,
    proveedores: datos.proveedores.map((p) => ({
      ...p,
      nombre: nombreVisible(p.nombre),
    })),
    contratos: datos.contratos.map((c) => ({
      ...c,
      entidad: { ...c.entidad, nombre: nombreVisible(c.entidad.nombre) },
      proveedor: {
        ...c.proveedor,
        nombre: c.proveedor.nombre ? nombreVisible(c.proveedor.nombre) : null,
      },
    })),
    flujo: {
      ...datos.flujo,
      nodos: datos.flujo.nodos.map((n) =>
        n.capa === "entidad" || n.capa === "proveedor"
          ? {
              ...n,
              etiqueta: nombreVisible(n.etiqueta) || "Sin nombre publicado",
            }
          : n,
      ),
    },
  };
  publicos.set(datos, resultado);
  return resultado;
}

export function sedes({ contratos, territorio, necesidad }: Sismo) {
  const grupos = Map.groupBy(contratos, (c) => c.entidad.divipola);
  const censo = new Map(necesidad?.municipios.map((m) => [m.codigo, m]));
  return territorio
    .map((t) => {
      const grupo = grupos.get(t.divipola) ?? [];
      const m = censo.get(t.divipola);
      return {
        ...t,
        pagos: pagosInformados(grupo),
        alcance: cobertura(grupo, t),
        ipm: m?.ipm ?? null,
        porHogar: m?.hogares
          ? String(BigInt(t.valorCop) / BigInt(m.hogares))
          : null,
      };
    })
    .sort((a, b) =>
      BigInt(a.valorCop) > BigInt(b.valorCop)
        ? -1
        : BigInt(a.valorCop) < BigInt(b.valorCop)
          ? 1
          : 0,
    );
}

export function plataformaCorte({ contratos }: Pick<Sismo, "contratos">) {
  const uno = contratos.some((c) => c.plataforma === "secop_i");
  const dos = contratos.some((c) => c.plataforma !== "secop_i");
  return uno ? (dos ? "SECOP I y II" : "SECOP I") : "SECOP II";
}

export function fuenteCorte(datos: Sismo) {
  return `${plataformaCorte(datos)} · Corte ${datos.meta.corteDatos}`;
}

export function senalesProveedores({ proveedores }: Sismo) {
  const conSenal = proveedores.filter((p) => p.senales.length);
  const grupos = new Map<string, number>();
  for (const p of conSenal) {
    for (const codigo of new Set(p.senales.map((s) => s.codigo))) {
      grupos.set(codigo, (grupos.get(codigo) ?? 0) + 1);
    }
  }
  return { cantidad: conSenal.length, grupos };
}

export function basesSemanales({ semanas, meta }: Sismo) {
  let total = 0n;
  const bases = semanas
    .toSorted((a, b) => a.semana.localeCompare(b.semana))
    .map(({ semana, valorCop }) => {
      total += BigInt(valorCop);
      return { semana, valor: String(total) };
    });
  return String(total) === meta.totales.valorCop ? bases : [];
}
