import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { conTransaccion, ejecutar } from "@control-vivo/kernel";
import {
  copDesdeTexto,
  digitoVerificacionNit,
  type ResultadoAccion,
} from "@control-vivo/ontology";
import { cerrarPool } from "../../packages/kernel/src/db";
import {
  escribirEnStaging,
  leerPublicado,
  publicarDesdeStaging,
} from "./publicar";
import { type Contrato, type Evaluacion, resumir } from "./reproducir-resumen";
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

type Entrada = {
  contratos: Contrato[];
  proveedores: ProveedorInstantanea[];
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
    filas.push({
      contrato,
      evaluacion: {
        ...base,
        decision: resultado.decision,
        alertas: resultado.alertas.map((a) => a.codigo),
      },
    });
  }
  return resumir(
    filas,
    entrada.corteDatos,
    entrada.motorCommit,
    huellaRubros(),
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
  ]);
  const workspaceId = randomUUID();
  try {
    const [contratos, proveedores, meta] = await Promise.all([
      leerPublicado<Contrato[]>("contratos.json"),
      leerPublicado<ProveedorInstantanea[]>("proveedores.json"),
      leerPublicado<{ corteDatos: string }>("meta.json"),
    ]);
    const resumen = await reproducir(
      {
        contratos,
        proveedores,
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
