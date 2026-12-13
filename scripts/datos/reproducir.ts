import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { conTransaccion, ejecutar } from "@control-vivo/kernel";
import {
  claveFacturaSinCufe,
  clavePagoSecop,
  copDesdeTexto,
  digitoVerificacionNit,
  type NivelAlerta,
  type ResultadoAccion,
} from "@control-vivo/ontology";
import { cerrarPool } from "../../packages/kernel/src/db";
import {
  escribirEnStaging,
  leerPublicado,
  publicarDesdeStaging,
} from "./publicar";
import {
  type Contrato,
  type Evaluacion,
  type ResumenFacturacionSecop,
  resumir,
} from "./reproducir-resumen";
import { PERFIL, rubroDe } from "./rubros";
import { esNitPersonaJuridica, type ProveedorInstantanea } from "./transformar";

export function validarDestino(url: string | undefined, hospedada = false) {
  const destino = url && URL.canParse(url) ? new URL(url) : null;
  if (
    !destino ||
    !["postgres:", "postgresql:"].includes(destino.protocol) ||
    !destino.hostname ||
    destino.searchParams.has("host") ||
    destino.searchParams.has("hostaddr")
  ) {
    throw new Error(
      "DATABASE_URL debe identificar un único servidor PostgreSQL.",
    );
  }
  if (!hospedada && !["127.0.0.1", "localhost"].includes(destino.hostname)) {
    throw new Error(
      "La reproducción exige PostgreSQL local. Solo el orquestador puede autorizar --hospedada.",
    );
  }
}

function identificador(r: ResultadoAccion, campo: string) {
  const id = r.datos[campo];
  if (typeof id !== "string")
    throw new Error(`${r.actionId} no devolvió ${campo}`);
  return id;
}

export type FacturaSecopCruda = {
  id: string;
  estado?: string;
  valorTotalCop?: string | null;
  pagoConfirmado?: boolean | null;
};

export type PagoSecopCrudo = {
  id: string;
  estado?: string;
  valorAPagarCop?: string | null;
  fechaReal?: string | null;
};

export type InsumoFactura = [
  id: string,
  clase: number | null,
  fecha: string | null,
];

export type FacturaSecopEntrada = {
  contratoId: string;
  claveSecop: string;
  estadoSecop: string;
  pagoConfirmado: boolean | null;
  montoCop: string;
  fechaFactura: string | null;
  claseNumero: number | null;
  facturadoClasesDistintasContratoCop: string | null;
  secuencia: number;
};

export type PagoSecopEntrada = {
  contratoId: string;
  clavePago: string;
  estadoSecop: string;
  montoCop: string;
  fechaReal: string | null;
  fechaMinimaFacturaContrato: string | null;
  facturadoClasesDistintasContratoCop: string | null;
  secuencia: number;
};

export function prepararFacturasYPagosSecop(
  facturasCrudas: readonly FacturaSecopCruda[],
  pagosCrudos: readonly PagoSecopCrudo[],
  insumosFacturas: readonly InsumoFactura[] = [],
): { facturas: FacturaSecopEntrada[]; pagos: PagoSecopEntrada[] } {
  // Conservamos TODAS las filas de insumos (incluidas las sin fecha o clase)
  // para verificar unicidad sobre el universo original antes de cualquier filtro.
  const insumosPorContrato = new Map<
    string,
    { fecha: string | null; clase: number | null }[]
  >();
  for (const [id, clase, fecha] of insumosFacturas) {
    const lista = insumosPorContrato.get(id) ?? [];
    lista.push({ fecha: fecha ? fecha.slice(0, 10) : null, clase });
    insumosPorContrato.set(id, lista);
  }
  for (const lista of insumosPorContrato.values()) {
    lista.sort((a, b) => {
      const fa = a.fecha ?? "9999-99-99";
      const fb = b.fecha ?? "9999-99-99";
      const cmp = fa.localeCompare(fb);
      if (cmp !== 0) return cmp;
      return (a.clase ?? 0) - (b.clase ?? 0);
    });
  }

  const facturasPorContrato = Map.groupBy(facturasCrudas, (f) => f.id);
  const contratosOrdenados = [...facturasPorContrato.keys()].sort();
  const facturas: FacturaSecopEntrada[] = [];
  const fechaMinimaPorContrato = new Map<string, string | null>();
  const sumaClasesPorContrato = new Map<string, string | null>();
  for (const contratoId of contratosOrdenados) {
    const crudas = [...(facturasPorContrato.get(contratoId) ?? [])].sort(
      (a, b) => {
        const m =
          BigInt(a.valorTotalCop ?? "0") - BigInt(b.valorTotalCop ?? "0");
        if (m !== 0n) return m < 0n ? -1 : 1;
        const e = (a.estado ?? "").localeCompare(b.estado ?? "");
        if (e !== 0) return e;
        return (
          Number(Boolean(a.pagoConfirmado)) - Number(Boolean(b.pagoConfirmado))
        );
      },
    );
    const todasOriginales = insumosPorContrato.get(contratoId) ?? [];
    const mismoConteo = crudas.length === todasOriginales.length;
    const todasTienenFecha =
      mismoConteo && todasOriginales.every((x) => x.fecha !== null);
    const todasTienenClase =
      mismoConteo && todasOriginales.every((x) => x.clase !== null);
    const todasPositivas = crudas.every(
      (f) => BigInt(f.valorTotalCop ?? "0") > 0n,
    );
    const montosDistintos = new Set(crudas.map((f) => f.valorTotalCop ?? "0"))
      .size;
    const fechasDistintas = new Set(todasOriginales.map((x) => x.fecha)).size;
    const clasesDistintas = new Set(todasOriginales.map((x) => x.clase)).size;

    // Decidimos unicidad sobre TODAS las filas originales (incluyendo valor 0 y sin fecha).
    // Si hay filas en cero o sin fecha y el mapeo no es 1-a-1 provable, dejamos fechaFactura y claseNumero en null.
    const universoCompleto = mismoConteo && todasTienenFecha && todasPositivas;
    // Si hay múltiples filas (incluso con montos iguales pero distinto estado/confirmación),
    // solo persistimos fecha y clase cuando toda la evidencia comparte la misma fecha y clase.
    const asociacionFechaUnica =
      universoCompleto &&
      todasTienenClase &&
      (crudas.length <= 1 || (fechasDistintas === 1 && clasesDistintas === 1));
    const asociacionClaseUnica = asociacionFechaUnica;

    // Suma por clases distintas a nivel de contrato (sin necesitar emparejar fila a fila).
    let sumaClasesContrato: string | null = null;
    if (mismoConteo && todasTienenClase && crudas.length > 0) {
      if (clasesDistintas === crudas.length) {
        sumaClasesContrato = crudas
          .reduce((s, f) => s + BigInt(f.valorTotalCop ?? "0"), 0n)
          .toString();
      } else if (clasesDistintas === 1) {
        sumaClasesContrato = crudas
          .reduce((m, f) => {
            const v = BigInt(f.valorTotalCop ?? "0");
            return v > m ? v : m;
          }, 0n)
          .toString();
      } else if (montosDistintos === 1) {
        sumaClasesContrato = (
          BigInt(clasesDistintas) * BigInt(crudas[0]?.valorTotalCop ?? "0")
        ).toString();
      }
    }

    sumaClasesPorContrato.set(contratoId, sumaClasesContrato);
    fechaMinimaPorContrato.set(
      contratoId,
      todasTienenFecha && todasOriginales.length > 0
        ? todasOriginales[0].fecha
        : null,
    );

    const preliminares = crudas.map((f, idx) => {
      const montoCop = f.valorTotalCop ?? "0";
      const insumo = todasOriginales[idx];
      return {
        contratoId,
        estadoSecop: f.estado?.trim() || "Sin estado",
        pagoConfirmado: f.pagoConfirmado ?? null,
        montoCop,
        fechaFactura: asociacionFechaUnica ? (insumo?.fecha ?? null) : null,
        claseNumero: asociacionClaseUnica ? (insumo?.clase ?? null) : null,
      };
    });
    preliminares.sort((a, b) => {
      const fa = a.fechaFactura ?? "9999-99-99";
      const fb = b.fechaFactura ?? "9999-99-99";
      const cmp = fa.localeCompare(fb);
      if (cmp !== 0) return cmp;
      const m = BigInt(a.montoCop) - BigInt(b.montoCop);
      if (m !== 0n) return m < 0n ? -1 : 1;
      const e = a.estadoSecop.localeCompare(b.estadoSecop);
      if (e !== 0) return e;
      return (a.claseNumero ?? 0) - (b.claseNumero ?? 0);
    });
    const secuencias = new Map<string, number>();
    for (let i = 0; i < preliminares.length; i++) {
      const item = preliminares[i];
      const claveGrupo = `${item.fechaFactura ?? "sin-fecha"}|${item.montoCop}`;
      const secuencia = (secuencias.get(claveGrupo) ?? 0) + 1;
      secuencias.set(claveGrupo, secuencia);
      const esUltima = i === preliminares.length - 1;
      facturas.push({
        ...item,
        facturadoClasesDistintasContratoCop:
          sumaClasesContrato !== null
            ? esUltima
              ? sumaClasesContrato
              : "0"
            : null,
        secuencia,
        claveSecop: claveFacturaSinCufe({
          contratoId: item.contratoId,
          fecha: item.fechaFactura,
          montoCop: item.montoCop,
          secuencia,
        }),
      });
    }
  }

  const pagosOrdenados = [...pagosCrudos].sort((a, b) => {
    const c = a.id.localeCompare(b.id);
    if (c !== 0) return c;
    const fa = a.fechaReal ? a.fechaReal.slice(0, 10) : "9999-99-99";
    const fb = b.fechaReal ? b.fechaReal.slice(0, 10) : "9999-99-99";
    const f = fa.localeCompare(fb);
    if (f !== 0) return f;
    const m = BigInt(a.valorAPagarCop ?? "0") - BigInt(b.valorAPagarCop ?? "0");
    if (m !== 0n) return m < 0n ? -1 : 1;
    return (a.estado ?? "").localeCompare(b.estado ?? "");
  });
  const secuenciasPagos = new Map<string, number>();
  const pagos: PagoSecopEntrada[] = [];
  for (const p of pagosOrdenados) {
    const fechaReal = p.fechaReal ? p.fechaReal.slice(0, 10) : null;
    const montoCop = p.valorAPagarCop ?? "0";
    const claveGrupo = `${p.id}|${fechaReal ?? "sin-fecha"}|${montoCop}`;
    const secuencia = (secuenciasPagos.get(claveGrupo) ?? 0) + 1;
    secuenciasPagos.set(claveGrupo, secuencia);
    const fechaMinimaFacturaContrato = fechaMinimaPorContrato.get(p.id) ?? null;
    const facturadoClasesDistintasContratoCop =
      sumaClasesPorContrato.get(p.id) ?? null;
    pagos.push({
      contratoId: p.id,
      estadoSecop: p.estado?.trim() || "Sin estado",
      montoCop,
      fechaReal,
      fechaMinimaFacturaContrato,
      facturadoClasesDistintasContratoCop,
      secuencia,
      clavePago: clavePagoSecop({
        contratoId: p.id,
        fecha: fechaReal,
        montoCop,
        secuencia,
      }),
    });
  }

  return { facturas, pagos };
}

type Entrada = {
  contratos: Contrato[];
  proveedores: ProveedorInstantanea[];
  facturas?: FacturaSecopEntrada[];
  pagos?: PagoSecopEntrada[];
  corteDatos: string;
  motorCommit: string;
};

/**
 * Por defecto crea el espacio y usa una llave nueva por acción: una corrida
 * de un solo uso para regenerar `reproduccion.json`. Con `reanudable`, el
 * espacio ya existe (lo aprovisionó `db:cuentas`) y cada acción lleva una
 * llave estable `<prefijo><paso>`: repetir la corrida devuelve lo ya
 * registrado y no agrega nada a la espina.
 */
export type OpcionesReproduccion = {
  hospedada?: boolean;
  reanudable?: { prefijo: string };
};

export async function reproducir(
  entrada: Entrada,
  workspaceId: string = randomUUID(),
  hospedadaOOpciones: boolean | OpcionesReproduccion = false,
) {
  const opciones: OpcionesReproduccion =
    typeof hospedadaOOpciones === "boolean"
      ? { hospedada: hospedadaOOpciones }
      : hospedadaOOpciones;
  const hospedada = opciones.hospedada ?? false;
  const reanudable = opciones.reanudable;
  validarDestino(process.env.DATABASE_URL, hospedada);
  const ordenados = [...entrada.contratos].sort((a, b) => {
    const x = a.firmadoEn + a.id;
    const y = b.firmadoEn + b.id;
    return x < y ? -1 : x > y ? 1 : 0;
  });
  if (new Set(ordenados.map((c) => c.id)).size !== ordenados.length)
    throw new Error("Hay contratos repetidos.");
  // Única operación de infraestructura. La PK rechaza también un intento
  // concurrente de reutilización antes de cualquier acción de dominio.
  if (!reanudable) {
    await conTransaccion(async (tx) => {
      await tx.query(
        "insert into workspaces (id, nombre, perfil) values ($1, $2, 'fondo_milagro')",
        [workspaceId, "Sismo 2026 · contratos reales"],
      );
      return { confirmar: true, valor: undefined };
    });
  }

  async function accion(
    actionId: string,
    payload: unknown,
    contratoId: string | undefined,
    paso: string,
  ) {
    const rol = actionId === "asignacion.crear" ? "ordenador" : "coordinador";
    const r = await ejecutar({
      workspaceId,
      actionId,
      payload,
      mode: "commit",
      usuario: { id: `reproduccion-${rol}`, rol },
      idempotencyKey: reanudable
        ? `${reanudable.prefijo}${paso}`
        : randomUUID(),
    });
    if (
      r.error ||
      !r.eventoId ||
      (r.repetido && !reanudable) ||
      (!r.ok &&
        actionId !== "asignacion.crear" &&
        actionId !== "proveedor.inscribir")
    ) {
      throw new Error(
        `${actionId} (${contratoId ?? "perfil"}): ${JSON.stringify(r.error ?? r.alertas)}`,
      );
    }
    return r;
  }

  const rubros = new Map<string, string>();
  const reparto = [];
  for (const [codigo, nombre, frente, urgencia, pisoBps, bps] of PERFIL) {
    const r = await accion(
      "rubro.crear",
      { codigo, nombre, frente, urgencia, pisoBps },
      undefined,
      `rubro:${codigo}`,
    );
    const rubroId = identificador(r, "rubroId");
    rubros.set(codigo, rubroId);
    reparto.push({ rubroId, bps });
  }
  await accion(
    "topes.definir",
    {
      reparto,
      motivo: "Distribución inicial de la semilla Fondo Milagro",
    },
    undefined,
    "topes",
  );

  const actores = new Map<string, string>();
  // Primero se financia el corte completo, incluso los contratos sin
  // asignación evaluable. Ambas fases conservan el orden de firma e ID.
  for (const { id, entidad, valorCop } of ordenados) {
    let actorId = actores.get(entidad.nit);
    if (!actorId) {
      const r = await accion(
        "actor.registrar",
        {
          nombre: entidad.nombre,
          nit: entidad.nit,
          tipo: "publico",
        },
        id,
        `actor:${entidad.nit}`,
      );
      actorId = identificador(r, "actorId");
      actores.set(entidad.nit, actorId);
    }

    if (copDesdeTexto(valorCop) > 0n) {
      await accion(
        "presupuesto.comprometer",
        {
          actorId,
          montoCop: valorCop,
          soporte: id,
        },
        id,
        `aporte:${id}`,
      );
    }
  }

  const registros = new Map(entrada.proveedores.map((p) => [p.nit, p]));
  const inscritos = new Map<string, ResultadoAccion>();
  const anteriores = new Map<string, number>();
  const asignacionesPorContrato = new Map<string, string>();
  const filas: { contrato: Contrato; evaluacion: Evaluacion }[] = [];
  for (const contrato of ordenados) {
    const { id, entidad, proveedor, valorCop } = contrato;
    const rubro = rubroDe(contrato);
    const registro =
      proveedor.tipo === "juridica" ? registros.get(proveedor.id) : undefined;
    const senalesRegistro = registro?.senales.map((s) => s.codigo) ?? [];
    const base = { id, rubro, senalesRegistro } as const;
    // SECOP puede mostrar un mismo NIT con o sin dígito de verificación.
    const nit = registro?.nit.slice(0, 9);
    const previos = nit ? (anteriores.get(nit) ?? 0) : 0;
    if (nit) anteriores.set(nit, previos + 1);
    const monto = copDesdeTexto(valorCop);
    const completo =
      registro?.ruesMatriculadoEn &&
      registro.ciiu &&
      esNitPersonaJuridica(registro.nit);
    const nitConDv =
      nit && completo
        ? `${nit}-${registro.nit[9] ?? digitoVerificacionNit(nit)}`
        : undefined;
    let inscripcion = nitConDv ? inscritos.get(nitConDv) : undefined;
    if (
      monto > 0n &&
      rubro !== "SIN_MAPEO" &&
      registro &&
      nitConDv &&
      !inscripcion
    ) {
      inscripcion = await accion(
        "proveedor.inscribir",
        {
          nit: nitConDv,
          razonSocial: registro.nombre,
          fechaConstitucion: registro.ruesMatriculadoEn,
          actividadCiiu: registro.ciiu,
          representanteLegal: "No disponible en la fuente pública",
          beneficiariosFinales: [],
          contratosPrevios: previos,
        },
        id,
        `proveedor:${nitConDv}`,
      );
      inscritos.set(nitConDv, inscripcion);
    }

    if (!inscripcion || rubro === "SIN_MAPEO" || monto === 0n) {
      const motivo =
        monto === 0n
          ? "MONTO_CERO"
          : proveedor.tipo === "natural" &&
              (proveedor.clasificacion === undefined ||
                proveedor.clasificacion === "persona_natural")
            ? "PERSONA_NATURAL"
            : !completo
              ? "REGISTRO_INCOMPLETO"
              : "SIN_MAPEO";
      filas.push({
        contrato,
        evaluacion: {
          ...base,
          decision: "no_evaluado",
          motivo,
          valorCop,
          alertas: [],
        },
      });
      continue;
    }
    const resultado =
      inscripcion.decision === "bloqueado"
        ? inscripcion
        : await accion(
            "asignacion.crear",
            {
              actorId: actores.get(entidad.nit),
              proveedorId: identificador(inscripcion, "proveedorId"),
              rubroId: rubros.get(rubro),
              concepto: contrato.objeto ?? id,
              municipio: entidad.municipio,
              montoCop: valorCop,
            },
            id,
            `asignacion:${id}`,
          );
    if (
      resultado.decision !== "bloqueado" &&
      typeof resultado.datos.asignacionId === "string"
    ) {
      asignacionesPorContrato.set(id, resultado.datos.asignacionId);
    }
    filas.push({
      contrato,
      evaluacion: {
        ...base,
        decision: resultado.decision,
        alertas: resultado.alertas.map((a) => a.codigo),
      },
    });
  }
  let facturacionSecop: ResumenFacturacionSecop | undefined;
  if (entrada.facturas !== undefined || entrada.pagos !== undefined) {
    const contratosPorId = new Map(ordenados.map((c) => [c.id, c]));
    const facturasEntrada = entrada.facturas ?? [];
    const pagosEntrada = entrada.pagos ?? [];
    const alertasPorCodigo = new Map<
      string,
      { codigo: string; nivel: NivelAlerta; n: number }
    >();
    let alertasTotal = 0;
    let facturasConValor = 0;
    let facturadoCop = 0n;
    const contratosConFactura = new Set<string>();
    for (const f of facturasEntrada) {
      const contrato = contratosPorId.get(f.contratoId);
      if (!contrato) {
        throw new Error(`Factura SECOP fuera del corte: ${f.contratoId}`);
      }
      contratosConFactura.add(f.contratoId);
      const monto = copDesdeTexto(f.montoCop);
      if (monto > 0n) {
        facturasConValor++;
        facturadoCop += monto;
      }
      const r = await accion(
        "factura.secop",
        {
          contratoId: f.contratoId,
          asignacionId: asignacionesPorContrato.get(f.contratoId) ?? null,
          claveSecop: f.claveSecop,
          sinCufe: true,
          estadoSecop: f.estadoSecop,
          pagoConfirmado: f.pagoConfirmado,
          montoCop: f.montoCop,
          valorContratoCop: contrato.valorCop,
          fechaFactura: f.fechaFactura,
          fechaInicioContrato: contrato.firmadoEn,
          fechaFinContrato: null,
          claseNumero: f.claseNumero,
          facturadoClasesDistintasContratoCop:
            f.facturadoClasesDistintasContratoCop,
          secuencia: f.secuencia,
        },
        f.contratoId,
        `factura:${f.claveSecop}`,
      );
      for (const a of r.alertas) {
        alertasTotal++;
        const prev = alertasPorCodigo.get(a.codigo) ?? {
          codigo: a.codigo,
          nivel: a.nivel,
          n: 0,
        };
        prev.n++;
        alertasPorCodigo.set(a.codigo, prev);
      }
    }

    let pagosPagados = 0;
    let pagadoCop = 0n;
    let pagosPlaneados = 0;
    let planeadoCop = 0n;
    let pagosPendientesRegistro = 0;
    let pagosRechazados = 0;
    const contratosConPago = new Set<string>();
    for (const p of pagosEntrada) {
      if (!contratosPorId.has(p.contratoId)) {
        throw new Error(`Pago SECOP fuera del corte: ${p.contratoId}`);
      }
      contratosConPago.add(p.contratoId);
      const monto = copDesdeTexto(p.montoCop);
      const estadoLower = p.estadoSecop.toLowerCase();
      if (estadoLower === "rechazado") {
        pagosRechazados++;
      } else if (monto === 0n) {
        pagosPendientesRegistro++;
      } else if (estadoLower === "pagado" && p.fechaReal !== null) {
        pagosPagados++;
        pagadoCop += monto;
      } else {
        pagosPlaneados++;
        planeadoCop += monto;
      }
      const r = await accion(
        "pago.secop",
        {
          contratoId: p.contratoId,
          asignacionId: asignacionesPorContrato.get(p.contratoId) ?? null,
          clavePago: p.clavePago,
          estadoSecop: p.estadoSecop,
          montoCop: p.montoCop,
          fechaReal: p.fechaReal,
          fechaMinimaFacturaContrato: p.fechaMinimaFacturaContrato,
          facturadoClasesDistintasContratoCop:
            p.facturadoClasesDistintasContratoCop,
          secuencia: p.secuencia,
        },
        p.contratoId,
        `pago:${p.clavePago}`,
      );
      for (const a of r.alertas) {
        alertasTotal++;
        const prev = alertasPorCodigo.get(a.codigo) ?? {
          codigo: a.codigo,
          nivel: a.nivel,
          n: 0,
        };
        prev.n++;
        alertasPorCodigo.set(a.codigo, prev);
      }
    }

    facturacionSecop = {
      facturas: facturasEntrada.length,
      facturasSinCufe: facturasEntrada.length,
      facturasConValor,
      facturadoCop: facturadoCop.toString(),
      contratosConFactura: contratosConFactura.size,
      pagos: pagosEntrada.length,
      pagosPagados,
      pagadoCop: pagadoCop.toString(),
      pagosPlaneados,
      planeadoCop: planeadoCop.toString(),
      pagosPendientesRegistro,
      pagosRechazados,
      contratosConPago: contratosConPago.size,
      alertas: alertasTotal,
      porAlerta: [...alertasPorCodigo.values()].sort((a, b) =>
        a.codigo.localeCompare(b.codigo),
      ),
    };
  }

  return resumir(
    filas,
    entrada.corteDatos,
    entrada.motorCommit,
    huellaRubros(),
    facturacionSecop,
  );
}

function huellaGit(argumentos: string[]) {
  const sha = execFileSync("git", argumentos, {
    encoding: "utf8",
    cwd: join(import.meta.dir, "../.."),
  }).trim();
  if (!/^[a-f0-9]{40}$/.test(sha))
    throw new Error("Git no devolvió una huella válida.");
  return sha;
}

export function huellaRubros() {
  return huellaGit(["hash-object", "scripts/datos/rubros.ts"]);
}

if (import.meta.main) {
  const hospedada = process.argv.slice(2).includes("--hospedada");
  validarDestino(process.env.DATABASE_URL, hospedada);
  const motorCommit = huellaGit([
    "log",
    "-1",
    "--format=%H",
    "--",
    "packages/kernel",
    "packages/ontology",
    ":!**/*.test.*",
  ]);
  const workspaceId = randomUUID();
  try {
    const [
      contratos,
      proveedores,
      facturasArchivo,
      pagosArchivo,
      meta,
      insumos,
    ] = await Promise.all([
      leerPublicado<Contrato[]>("contratos.json"),
      leerPublicado<ProveedorInstantanea[]>("proveedores.json"),
      leerPublicado<{ registros: FacturaSecopCruda[] }>("facturas.json"),
      leerPublicado<{ registros: PagoSecopCrudo[] }>("pagos.json"),
      leerPublicado<{ corteDatos: string }>("meta.json"),
      Bun.file(join(import.meta.dir, "insumos-reglas.json")).json() as Promise<{
        facturas: InsumoFactura[];
      }>,
    ]);
    const { facturas, pagos } = prepararFacturasYPagosSecop(
      facturasArchivo.registros,
      pagosArchivo.registros,
      insumos.facturas,
    );
    const resumen = await reproducir(
      {
        contratos,
        proveedores,
        facturas,
        pagos,
        corteDatos: meta.corteDatos,
        motorCommit,
      },
      workspaceId,
      hospedada,
    );
    // Escapar controles C1 conserva los nombres originales al formatear el JSON.
    const input = JSON.stringify(resumen).replace(
      /\p{Cc}/gu,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
    const json = execFileSync(
      join(import.meta.dir, "../../node_modules/.bin/biome"),
      ["format", "--stdin-file-path", "reproduccion.json"],
      { input },
    );
    await escribirEnStaging("reproduccion.json", json);
    await publicarDesdeStaging();
    console.log("Espacio de reproducción", workspaceId);
    console.log(JSON.stringify(resumen.totales, null, 2));
  } finally {
    await cerrarPool();
  }
}
