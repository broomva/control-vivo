import {
  type Alerta,
  empresaReciente,
  enListaRestrictivaSimulada,
  evaluarInscripcion,
  HALLAZGOS_PROVEEDOR,
  nitValido,
  proveedorInscribir,
  proveedorResolver,
  proveedorVerificar,
} from "@control-vivo/ontology";
import { registrarHandler } from "../../ejecutor";
import type { Comprobante } from "../../verificaciones/consulta";
import { alertaNoDisponible, bloquear, registrar } from "./resultado";

function matriculaActiva(rues: Comprobante) {
  return (
    rues.estado === "encontrado" &&
    rues.datos.estadoRues?.toUpperCase() === "ACTIVA" &&
    !rues.datos.fechaCancelacion
  );
}
function resumenRues(rues: Comprobante) {
  return {
    ...rues.datos,
    simulado: false,
    simulada: false,
    fuente: "rues",
    resultadoRues: rues.estado,
    matriculaActiva: matriculaActiva(rues),
    verificadoEn: rues.solicitadoEn,
  };
}
function revisarMatricula(rues: Comprobante, hoy: string): Alerta | null {
  if (rues.origen === "simulado") return null;
  if (rues.estado === "no_disponible") return alertaNoDisponible("RUES");
  if (!matriculaActiva(rues))
    return {
      nivel: "revision",
      codigo: "PROVEEDOR_NO_HABILITADO",
      mensaje: "RUES no acredita una matrícula activa para el NIT.",
    };
  // El catálogo RUES fija el cierre de la renovación anual el 31 de marzo.
  const anioExigible =
    Number(hoy.slice(0, 4)) - (hoy.slice(5) <= "03-31" ? 1 : 0);
  const anioInscripcion = Number(rues.datos.fechaConstitucion?.slice(0, 4));
  if (
    anioInscripcion < anioExigible &&
    Number(rues.datos.anioRenovacion) < anioExigible
  )
    return {
      nivel: "revision",
      codigo: "PROVEEDOR_NO_HABILITADO",
      mensaje: `RUES no acredita renovación para ${anioExigible}.`,
    };
  return null;
}

registrarHandler(
  proveedorInscribir,
  async ({ tx, workspace, verificar }, entrada) => {
    const {
      rows: [fechas],
    } = await tx.query<{ creacion: string; hoy: string }>(
      `select (creado_en at time zone 'America/Bogota')::date::text as creacion,
            (now() at time zone 'America/Bogota')::date::text as hoy
       from workspaces where id = $1`,
      [workspace.id],
    );
    if (!nitValido(entrada.nit))
      return bloquear("NIT_INVALIDO", HALLAZGOS_PROVEEDOR.NIT_INVALIDO, {
        simulada: true,
        enListaRestrictiva: false,
      });
    const enListaRestrictiva = enListaRestrictivaSimulada(entrada.nit);
    if (enListaRestrictiva)
      return bloquear(
        "PROVEEDOR_LISTA_RESTRICTIVA",
        HALLAZGOS_PROVEEDOR.PROVEEDOR_LISTA_RESTRICTIVA,
        {
          simulada: true,
          enListaRestrictiva,
          listaRestrictivaSimulada: true,
        },
      );

    const existe = await tx.query(
      "select 1 from proveedores where workspace_id=$1 and nit=$2",
      [workspace.id, entrada.nit],
    );
    if (existe.rowCount)
      return bloquear(
        "PROVEEDOR_DUPLICADO",
        "Ya hay un proveedor inscrito con este NIT.",
      );

    const rues = await verificar({
      fuente: "rues",
      nit: entrada.nit,
      personaJuridica: entrada.tipoPersona === "juridica",
    });
    const simulada = rues.origen === "simulado";
    const fechaConstitucion =
      rues.datos.fechaConstitucion ?? entrada.fechaConstitucion;
    const resultado = evaluarInscripcion(
      {
        ...entrada,
        fechaConstitucion,
        fechaCreacionWorkspace: fechas.creacion,
      },
      fechas.hoy,
      enListaRestrictiva,
    );
    const alertas: Alerta[] = resultado.hallazgos.map((codigo) => ({
      nivel: "revision",
      codigo,
      mensaje: HALLAZGOS_PROVEEDOR[codigo],
      datos: { simulada },
    }));
    const matricula = revisarMatricula(rues, fechas.hoy);
    if (matricula) alertas.push(matricula);
    const estado = alertas.length ? "nuevo_en_revision" : "precalificado";
    const verificacion = {
      ...resultado,
      estado,
      hallazgos: alertas.map((a) => a.codigo),
      tipoPersona: entrada.tipoPersona ?? null,
      listaRestrictivaSimulada: true,
      montoMaximoCop: resultado.montoMaximoCop.toString(),
      ...(simulada
        ? {
            simulada: true,
            simulado: true,
            representanteLegal: entrada.representanteLegal,
            beneficiariosFinales: entrada.beneficiariosFinales,
          }
        : resumenRues(rues)),
      contratosPrevios: entrada.contratosPrevios,
    };
    const {
      rows: [proveedor],
    } = await tx.query<{ id: string }>(
      `insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu,
                              estado, monto_maximo_cop, verificacion)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (workspace_id,nit) do nothing returning id`,
      [
        workspace.id,
        entrada.nit,
        rues.datos.razonSocial ?? entrada.razonSocial,
        fechaConstitucion,
        rues.datos.actividadCiiu ?? entrada.actividadCiiu,
        estado,
        verificacion.montoMaximoCop,
        verificacion,
      ],
    );
    if (!proveedor)
      return bloquear(
        "PROVEEDOR_DUPLICADO",
        "Ya hay un proveedor inscrito con este NIT.",
      );
    return registrar(
      {
        proveedorId: proveedor.id,
        estado,
        montoMaximoCop: verificacion.montoMaximoCop,
        verificacion,
      },
      alertas.map((alerta) => ({
        ...alerta,
        datos: { ...alerta.datos, proveedorId: proveedor.id },
      })),
    );
  },
);

registrarHandler(
  proveedorResolver,
  async ({ tx, workspace }, { proveedorId, decision, motivo }) => {
    const estado = decision === "precalificar" ? "precalificado" : "rechazado";
    const cambio = await tx.query(
      `update proveedores set estado = $3
      where workspace_id = $1 and id = $2 and estado = 'nuevo_en_revision'`,
      [workspace.id, proveedorId, estado],
    );
    if (!cambio.rowCount)
      return bloquear(
        "PROVEEDOR_NO_EN_REVISION",
        "El proveedor no está pendiente de revisión.",
      );
    return registrar({ proveedorId, estado, motivo });
  },
);

registrarHandler(
  proveedorVerificar,
  async ({ tx, workspace, verificar }, { proveedorId, fuente }) => {
    const {
      rows: [proveedor],
    } = await tx.query<{
      nit: string;
      estado: string;
      juridica: boolean;
      hoy: string;
    }>(
      "select nit, estado, verificacion->>'tipoPersona' = 'juridica' as juridica, (now() at time zone 'America/Bogota')::date::text as hoy from proveedores where workspace_id=$1 and id=$2",
      [workspace.id, proveedorId],
    );
    if (!proveedor)
      return bloquear(
        "PROVEEDOR_NO_HABILITADO",
        "El proveedor no pertenece al espacio.",
      );
    const recibo = await verificar({
      fuente,
      nit: proveedor.nit,
      personaJuridica: proveedor.juridica === true,
    });
    const alertas: Alerta[] = [];
    if (fuente === "rues" && recibo.origen === "croma") {
      const matricula = revisarMatricula(recibo, proveedor.hoy);
      if (matricula) alertas.push(matricula);
      if (
        recibo.datos.fechaConstitucion &&
        empresaReciente(recibo.datos.fechaConstitucion, proveedor.hoy)
      )
        alertas.push({
          nivel: "revision",
          codigo: "EMPRESA_RECIENTE",
          mensaje: HALLAZGOS_PROVEEDOR.EMPRESA_RECIENTE,
        });
      await tx.query(
        `update proveedores set razon_social=coalesce($3,razon_social),fecha_constitucion=coalesce($4,fecha_constitucion),
        actividad_ciiu=coalesce($5,actividad_ciiu),verificacion=(verificacion - 'motivo') || $6::jsonb where workspace_id=$1 and id=$2`,
        [
          workspace.id,
          proveedorId,
          recibo.datos.razonSocial,
          recibo.datos.fechaConstitucion,
          recibo.datos.actividadCiiu,
          resumenRues(recibo),
        ],
      );
    } else if (
      recibo.estado === "no_disponible" ||
      recibo.estado === "no_encontrado"
    )
      alertas.push(
        recibo.datos.motivo === "NIT_NO_ADMITIDO"
          ? {
              nivel: "revision",
              codigo: "VERIFICACION_NO_DISPONIBLE",
              mensaje:
                "Contraloría no admite consultas con NIT de persona jurídica.",
            }
          : alertaNoDisponible(fuente),
      );
    if (recibo.datos.antecedentes || recibo.datos.sanciones)
      alertas.push({
        nivel: "revision",
        codigo: "PROVEEDOR_CON_ANTECEDENTES",
        mensaje:
          "La fuente reporta antecedentes o sanciones para el proveedor.",
      });
    let estado = proveedor.estado;
    if (alertas.length) {
      const cambio = await tx.query<{ estado: string }>(
        "update proveedores set estado='nuevo_en_revision' where workspace_id=$1 and id=$2 and estado='precalificado' returning estado",
        [workspace.id, proveedorId],
      );
      estado = cambio.rows[0]?.estado ?? estado;
    }
    return registrar(
      { proveedorId, fuente, estado, simulada: recibo.origen === "simulado" },
      alertas,
    );
  },
);
