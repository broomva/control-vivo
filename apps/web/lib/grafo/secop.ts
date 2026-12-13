import {
  esProveedorJuridicoVerificado,
  partePublica,
} from "@control-vivo/ontology";
import { validarProveedores } from "@/lib/atlas/opcionales";
import { esRubroConocido, nombreRubro } from "@/lib/atlas/reproduccion";
import { type ContratoSecop, conPago, enlacePublico } from "@/lib/atlas/sismo";
import contratos from "@/public/datos/sismo/contratos.json";
import entregas from "@/public/datos/sismo/entregas.json";
import facturas from "@/public/datos/sismo/facturas.json";
import flujo from "@/public/datos/sismo/flujo.json";
import meta from "@/public/datos/sismo/meta.json";
import pagos from "@/public/datos/sismo/pagos.json";
import proveedores from "@/public/datos/sismo/proveedores.json";
import reglas from "@/public/datos/sismo/reglas.json";
import reproduccion from "@/public/datos/sismo/reproduccion.json";
import type { Caso } from "./modelo";

export const corte = meta.corteDatos;

// La proyección al cliente conserva el expediente, sin los documentos de las partes.
export function casosSecop(reservaPersonas = false): Caso[] {
  const nombres = new Map(
    flujo.nodos
      .filter((n) => n.capa === "fuente")
      .map((n) => [n.id, n.etiqueta]),
  );
  const empresas = new Map(
    validarProveedores(proveedores, meta.fuentes).map((p) => [p.nit, p]),
  );
  const ejemplos = Map.groupBy(
    reglas.corteDatos === corte ? reglas.reglas.flatMap((r) => r.ejemplos) : [],
    (e) => e.contrato,
  );
  const porContrato = <T extends { id: string }>(archivo: {
    fuente: { corteDatos: string };
    registros: T[];
  }) =>
    Map.groupBy(
      archivo.fuente.corteDatos === corte ? archivo.registros : [],
      (f) => f.id,
    );
  const documentos = porContrato(facturas);
  const ejecucion = porContrato(entregas);
  const plan = porContrato(pagos);
  const rubros = new Map(
    reproduccion.corteDatos === corte
      ? reproduccion.contratos.map((e) => [e.id, e.rubro])
      : [],
  );
  return (contratos as ContratoSecop[])
    .map((c): Caso => {
      const proveedor = partePublica({
        clase: "proveedor",
        id: c.proveedor.id,
        nombre: c.proveedor.nombre ?? "",
        verificacion: c.proveedor,
      });
      const entidad = partePublica({
        clase: "aportante",
        id: c.entidad.nit,
        nombre: c.entidad.nombre,
        tipo: c.entidad.orden,
      });
      const rubro = rubros.get(c.id);
      const senales: Caso["senales"] = (ejemplos.get(c.id) ?? []).map((e) => ({
        tipo: "contrato",
        texto: e.hecho,
        url: enlacePublico(e.fuente.url),
      }));
      const empresa =
        c.proveedor.tipo === "juridica"
          ? empresas.get(c.proveedor.id)
          : undefined;
      for (const s of empresa?.senales ?? []) {
        const url = meta.fuentes.find((f) => f.id === s.fuente)?.url;
        senales.push({
          tipo: "proveedor",
          texto: s.detalle,
          url: url ? enlacePublico(url) : undefined,
        });
      }
      return {
        id: c.id,
        origen: c.plataforma === "secop_i" ? "SECOP I" : "SECOP II",
        entidad: entidad.nombre || "Sin nombre publicado",
        proveedor:
          reservaPersonas && !esProveedorJuridicoVerificado(c.proveedor)
            ? ""
            : proveedor.nombre,
        municipio: c.entidad.municipio,
        departamento: c.entidad.departamento,
        rubro: esRubroConocido(rubro) ? nombreRubro(rubro) : undefined,
        fecha: c.firmadoEn,
        concepto: reservaPersonas ? c.tipoContrato : c.objeto || c.tipoContrato,
        valor: c.valorCop,
        url: enlacePublico(c.url),
        fuentes: Object.entries(c.fuentes).flatMap(([clave, valor]) => {
          const nombre = nombres.get(`fuente:${clave}`);
          return nombre && BigInt(valor) > 0n ? [{ nombre, valor }] : [];
        }),
        facturas: (documentos.get(c.id) ?? []).map((f) => ({
          valor: f.valorTotalCop,
          estado: f.estado,
        })),
        entregas: (ejecucion.get(c.id) ?? []).map(
          (e) =>
            `${e.tipo ?? "Entrega"} · prevista ${e.esperada ?? "sin fecha"} · real ${e.real ?? "sin fecha"}`,
        ),
        pagado: conPago(c) ? c.pagadoCop : null,
        pagos: [],
        plan: (plan.get(c.id) ?? []).map((p) => ({
          estado: p.estado,
          fecha: p.fechaReal,
          valor: p.valorAPagarCop,
        })),
        senales: reservaPersonas ? [] : senales,
      };
    })
    .sort((a, b) => {
      const x = BigInt(a.pagado ?? "0"),
        y = BigInt(b.pagado ?? "0");
      return x === y ? a.id.localeCompare(b.id) : x > y ? -1 : 1;
    });
}
