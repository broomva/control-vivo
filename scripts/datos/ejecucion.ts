import { corte, dinero, filas, fuente, prepararEnStaging } from "./fuentes";
import { publicarDesdeStaging } from "./publicar";

type Fila = {
  id_contrato?: string;
  id_del_contrato?: string;
  identificadorcontrato?: string;
  estado?: string;
  valor_total?: string;
  pago_confirmado?: boolean;
  valor_a_pagar?: string;
  fecha_real_de_pago?: string;
  valor?: string;
  fechafinpoliza?: string;
  tipoejecucion?: string;
  fechadeentregaesperada?: string;
  fechadeentregareal?: string;
  registrado_en_siif?: boolean;
  estado_siif?: string;
  tipo?: string;
  fecha_de_aprobacion?: string;
};
const fecha = (s?: string) => s?.slice(0, 10) ?? null;

const fuentes = {
  facturas: {
    id: "ibyt-yi2f",
    nombre: "Facturas",
    clave: "id_contrato",
    campos: ["estado", "valor_total", "pago_confirmado"],
    limite:
      "El pago confirmado es el registrado en SECOP II. No se verificó el CUFE ante la DIAN. No se suman estas filas al plan de pagos.",
    proyectar: (r: Fila) => ({
      estado: r.estado,
      valorTotalCop: dinero(r.valor_total),
      pagoConfirmado: r.pago_confirmado ?? null,
    }),
  },
  pagos: {
    id: "uymx-8p3j",
    nombre: "Plan de pagos",
    clave: "id_del_contrato",
    campos: ["estado", "valor_a_pagar", "fecha_real_de_pago"],
    limite:
      "El valor a pagar pertenece al plan. La fecha real se conserva cuando está registrada. Las facturas pueden corresponder a los mismos pagos.",
    proyectar: (r: Fila) => ({
      estado: r.estado,
      valorAPagarCop: dinero(r.valor_a_pagar),
      fechaReal: fecha(r.fecha_real_de_pago),
    }),
  },
  garantias: {
    id: "gjp9-cutm",
    nombre: "Garantías",
    clave: "id_contrato",
    campos: ["estado", "valor", "fechafinpoliza"],
    limite:
      "Varias coberturas pueden pertenecer a una misma póliza. La suma de filas no equivale a cobertura única ni a pagos.",
    proyectar: (r: Fila) => ({
      estado: r.estado,
      valorCop: dinero(r.valor),
      finPoliza: fecha(r.fechafinpoliza),
    }),
  },
  entregas: {
    id: "mfmm-jqmq",
    nombre: "Ejecución de contratos",
    clave: "identificadorcontrato",
    campos: ["tipoejecucion", "fechadeentregaesperada", "fechadeentregareal"],
    limite:
      "La fecha real es la declarada en la plataforma. No certifica el recibo a satisfacción.",
    proyectar: (r: Fila) => ({
      tipo: r.tipoejecucion,
      esperada: fecha(r.fechadeentregaesperada),
      real: fecha(r.fechadeentregareal),
    }),
  },
  cdp: {
    id: "a86w-fh92",
    nombre: "Solicitudes de CDP",
    clave: "id_contrato",
    campos: ["registrado_en_siif", "estado_siif"],
    limite:
      "SECOP informa el estado de la solicitud. No se verificó directamente la disponibilidad presupuestal en SIIF.",
    proyectar: (r: Fila) => ({
      registradoEnSiif: r.registrado_en_siif ?? null,
      estadoSiif: r.estado_siif ?? null,
    }),
  },
  suspensiones: {
    id: "u99c-7mfm",
    nombre: "Suspensiones",
    clave: "id_contrato",
    campos: ["tipo", "fecha_de_aprobacion"],
    limite:
      "Puede haber varias filas por fecha. El número de filas no equivale al de suspensiones independientes.",
    proyectar: (r: Fila) => ({
      tipo: r.tipo,
      fechaAprobacion: fecha(r.fecha_de_aprobacion),
    }),
  },
} as const;

type Contrato = { id: string; proveedor: { tipo: string } };

export function ejecucion(
  nombre: keyof typeof fuentes,
  datos: Fila[],
  contratos: Contrato[],
  corteDatos: string,
) {
  const f = fuentes[nombre];
  const tipos = new Map(contratos.map((c) => [c.id, c.proveedor.tipo]));
  const anonimos = new Set<string>();
  const confirmados = new Set<string>();
  let pagosConfirmados = 0;
  let filasAnonimas = 0;
  let suma: bigint | null = null;
  const registros = [];
  for (const fila of datos) {
    const id = fila[f.clave];
    if (!id || !tipos.has(id)) throw new Error("Contrato fuera del corte.");
    if (nombre === "facturas" && fila.pago_confirmado === true) {
      pagosConfirmados++;
      confirmados.add(id);
    }
    if (tipos.get(id) === "juridica") {
      registros.push({ id, ...f.proyectar(fila) });
      continue;
    }
    // Para todos los demás tipos solo se acumulan cantidades de la fuente.
    anonimos.add(id);
    filasAnonimas++;
    const valor = dinero(
      nombre === "facturas"
        ? fila.valor_total
        : nombre === "pagos"
          ? fila.valor_a_pagar
          : nombre === "garantias"
            ? fila.valor
            : undefined,
    );
    if (valor !== null) suma = (suma ?? 0n) + BigInt(valor);
  }
  registros.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const contratosConRegistro = new Set(registros.map((r) => r.id)).size;
  return {
    fuente: fuente(corteDatos, { [f.id]: f.nombre }),
    limites: [
      "Solo se publica detalle de personas jurídicas verificadas. Para proveedores anonimizados se cuentan filas y contratos por fuente y se suman los importes informados, sin identificadores ni fechas. La falta de registros no prueba ausencia de actividad.",
      ...(nombre === "facturas" || nombre === "pagos"
        ? [
            "No se suman facturas, plan de pagos y valor contratado entre sí. Pueden representar la misma obligación en etapas distintas.",
          ]
        : []),
      f.limite,
    ],
    total: {
      filas: datos.length,
      contratos: contratosConRegistro + anonimos.size,
      ...(nombre === "facturas"
        ? {
            pagoConfirmado: {
              filas: pagosConfirmados,
              contratos: confirmados.size,
            },
          }
        : {}),
    },
    proveedoresAnonimizados: {
      filas: filasAnonimas,
      contratos: anonimos.size,
      sumaFilasCop: suma?.toString() ?? null,
    },
    contratosConRegistro,
    registros,
  };
}

if (import.meta.main) {
  const { ids, contratos, corteDatos } = await corte();
  const nombres = Object.keys(fuentes) as (keyof typeof fuentes)[];
  for (let i = 0; i < nombres.length; i += 2) {
    await Promise.all(
      nombres.slice(i, i + 2).map(async (nombre) => {
        const f = fuentes[nombre];
        const registros = await filas<Fila>(f.id, f.clave, ids, f.campos);
        const datos = ejecucion(nombre, registros, contratos, corteDatos);
        await prepararEnStaging(nombre, datos);
        console.log(
          nombre,
          datos.total,
          datos.registros.length,
          datos.proveedoresAnonimizados.filas,
        );
      }),
    );
  }
  await publicarDesdeStaging();
}
