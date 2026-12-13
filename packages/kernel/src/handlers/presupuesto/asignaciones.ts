import {
  type Alerta,
  alertaActividadProveedor,
  alertaDePrecio,
  asignacionAnular,
  asignacionAprobar,
  asignacionCrear,
  bloqueoPorEstadoProveedor,
  estadoCupo,
  evaluarAsignacion,
  evaluarPrecio,
  proponerRescate,
} from "@control-vivo/ontology";
import { type ContextoAccion, registrarHandler } from "../../ejecutor";
import { normalizarItem, normalizarUnidad } from "../../precios/catalogo";
import { buscarBanda } from "../../precios/lecturas";
import { alertaCapacidadFinanciera } from "../../verificaciones/capacidad";
import { bloqueo, existeActor, leerRubros, resultado } from "./comun";

function milesimas(cantidad: string) {
  const [entera, decimal = ""] = cantidad.split(".");
  return BigInt(entera + decimal.padEnd(3, "0"));
}

/**
 * Precio de referencia, leído en la transacción de la acción y sin red.
 *
 * Invariante: el precio que se compara con la banda sale siempre del dinero
 * que se aparta, monto / cantidad. El `precioUnitarioCop` declarado nunca se
 * compara; solo debe cuadrar con monto y cantidad (MONTO_NO_CUADRA).
 *
 * Regla: si el concepto está en la tabla curada, la asignación se compara con
 * su banda o lleva PRECIO_SIN_COMPARAR diciendo por qué no se pudo. Dejar un
 * campo en blanco nunca apaga el control para un ítem listado. Un concepto
 * fuera de la tabla no se juzga por precio.
 */
async function controlarPrecio(
  tx: ContextoAccion["tx"],
  entrada: {
    concepto: string;
    unidad?: string;
    cantidad?: string;
    monto: bigint;
  },
): Promise<Alerta | null> {
  const itemClave = normalizarItem(entrada.concepto);
  if (!itemClave) return null;
  const unidadBanda =
    entrada.unidad === undefined ? null : normalizarUnidad(entrada.unidad);
  const cantidadMilesimas =
    entrada.cantidad === undefined ? 0n : milesimas(entrada.cantidad);
  // Monto / cantidad en milésimas, entero y hacia abajo: sin flotantes.
  const precio =
    cantidadMilesimas > 0n ? (entrada.monto * 1000n) / cantidadMilesimas : null;
  const faltan: string[] = [];
  if (entrada.unidad === undefined) faltan.push("la unidad");
  else if (!unidadBanda)
    faltan.push(`una unidad conocida («${entrada.unidad}»)`);
  if (entrada.cantidad === undefined) faltan.push("la cantidad");
  else if (precio === null) faltan.push("una cantidad mayor que cero");
  const resultado =
    unidadBanda && precio !== null
      ? evaluarPrecio({
          precioUnitarioCop: precio,
          banda: await buscarBanda(tx, itemClave, unidadBanda),
        })
      : null;
  const origen = {
    precioDerivado: true,
    montoCop: entrada.monto.toString(),
    cantidad: entrada.cantidad ?? null,
  };
  if (!resultado || resultado.nivel === "sin_referencia") {
    const motivo = resultado
      ? `no hay una referencia con suficientes compras para ese ítem en ${unidadBanda}`
      : `falta ${faltan.join(" y ")}`;
    return {
      nivel: "revision",
      codigo: "PRECIO_SIN_COMPARAR",
      mensaje: `El precio no se comparó con la referencia: ${motivo}.`,
      datos: {
        itemClave,
        unidad: unidadBanda,
        precioUnitarioCop: precio?.toString() ?? null,
        motivo: resultado ? resultado.motivo : "FALTAN_DATOS",
        ...origen,
      },
    };
  }
  const alerta = alertaDePrecio(resultado);
  return alerta && { ...alerta, datos: { ...alerta.datos, ...origen } };
}

registrarHandler(asignacionCrear, async (ctx, entrada) => {
  const { tx, workspace, usuario } = ctx;
  const {
    rubroId,
    actorId,
    proveedorId,
    montoCop,
    concepto,
    municipio,
    cantidad,
    unidad,
    precioUnitarioCop,
  } = entrada;
  const monto = BigInt(montoCop);
  const rubros = await leerRubros(ctx, true);
  const rubro = rubros.find((r) => r.rubroId === rubroId);
  if (!rubro)
    return bloqueo(
      "RUBRO_NO_ENCONTRADO",
      "El rubro no pertenece a este espacio.",
    );
  if (rubro.esReserva)
    return bloqueo(
      "ASIGNACION_A_RESERVA",
      "Reasigne el porcentaje de la reserva a un rubro antes de apartar recursos.",
    );
  const consulta = await tx.query<{
    estado: string;
    en_lista_restrictiva: boolean;
    actividad_ciiu: string;
    monto_maximo_cop: string;
    asignado: string;
    ingresos: string | null;
    activos: string | null;
  }>(
    `select p.estado, p.en_lista_restrictiva, p.actividad_ciiu, p.monto_maximo_cop,
            p.verificacion->>'ingresosCop' as ingresos, p.verificacion->>'activosCop' as activos,
            (select coalesce(sum(a.monto_cop),0)::text from asignaciones a
              where a.workspace_id = p.workspace_id and a.proveedor_id = p.id and a.estado <> 'anulada') as asignado
       from proveedores p where p.workspace_id = $1 and p.id = $2`,
    [workspace.id, proveedorId],
  );
  const proveedor = consulta.rows[0];
  const inhabilitado = bloqueoPorEstadoProveedor(
    proveedor?.estado,
    proveedor?.en_lista_restrictiva,
    "habilitado",
  );
  if (inhabilitado)
    return bloqueo(inhabilitado.codigo, inhabilitado.mensaje, { proveedorId });
  const total = workspace.totalComprometidoCop;
  const cupo = evaluarAsignacion(total, rubro, monto);
  if (!cupo.permitido) {
    const estado = estadoCupo(total, rubro);
    return bloqueo(
      cupo.motivo,
      estado.congelado
        ? "El rubro está congelado por falta de respaldo."
        : "El monto supera el cupo disponible.",
      {
        rubroId,
        disponibleCop: estado.disponibleCop.toString(),
        sinRespaldoCop: estado.sinRespaldoCop.toString(),
        faltanteCop: cupo.faltanteCop.toString(),
        rescate: proponerRescate(total, rubros, rubroId, cupo.faltanteCop),
      },
    );
  }
  if (
    cantidad !== undefined &&
    precioUnitarioCop !== undefined &&
    milesimas(cantidad) * BigInt(precioUnitarioCop) !== monto * 1000n
  ) {
    return bloqueo(
      "MONTO_NO_CUADRA",
      "La cantidad por el precio unitario no coincide con el monto.",
    );
  }
  if (!(await existeActor(ctx, actorId)))
    return bloqueo(
      "ACTOR_NO_ENCONTRADO",
      "El actor no está registrado en este espacio.",
    );
  if (BigInt(proveedor.asignado) + monto > BigInt(proveedor.monto_maximo_cop)) {
    return bloqueo(
      "PROVEEDOR_SOBRE_MAXIMO",
      "La suma de las asignaciones supera el máximo del proveedor.",
      {
        proveedorId,
        asignadoCop: proveedor.asignado,
        montoMaximoCop: proveedor.monto_maximo_cop,
      },
    );
  }
  const actividad = alertaActividadProveedor(
    proveedor.actividad_ciiu,
    rubro.codigo,
  );
  const alertaPrecio = await controlarPrecio(tx, {
    concepto,
    unidad,
    cantidad,
    monto,
  });
  if (alertaPrecio?.nivel === "bloqueo") {
    return bloqueo(alertaPrecio.codigo, alertaPrecio.mensaje, {
      ...alertaPrecio.datos,
      rubroId,
      proveedorId,
    });
  }
  const asignacion = await tx.query<{ id: string }>(
    `insert into asignaciones (workspace_id,rubro_id,actor_id,proveedor_id,concepto,municipio,
          monto_cop,cantidad,unidad,precio_unitario_cop,solicitada_por,estado)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'apartada') returning id`,
    [
      workspace.id,
      rubroId,
      actorId,
      proveedorId,
      concepto,
      municipio,
      montoCop,
      cantidad,
      unidad,
      precioUnitarioCop,
      usuario.id,
    ],
  );
  await tx.query(
    "update rubros set apartada_cop = apartada_cop + $3 where workspace_id = $1 and id = $2",
    [workspace.id, rubroId, montoCop],
  );
  const asignacionId = asignacion.rows[0].id;
  const alertas: Alerta[] = [];
  const capacidad = alertaCapacidadFinanciera(
    monto,
    proveedor.ingresos,
    proveedor.activos,
  );
  if (capacidad)
    alertas.push({
      ...capacidad,
      datos: { ...capacidad.datos, proveedorId, asignacionId },
    });
  if (proveedor.estado === "nuevo_en_revision") {
    alertas.push({
      nivel: "revision",
      codigo: "PROVEEDOR_EN_REVISION",
      mensaje: "Se apartó el cupo. El proveedor sigue en revisión.",
      datos: { proveedorId, asignacionId },
    });
  }
  if (actividad) {
    alertas.push({
      ...actividad,
      datos: { ...actividad.datos, proveedorId, asignacionId, rubroId },
    });
  }
  if (alertaPrecio) {
    alertas.push({
      ...alertaPrecio,
      datos: { ...alertaPrecio.datos, proveedorId, asignacionId, rubroId },
    });
  }
  return resultado(
    {
      asignacionId,
      disponibleDespuesCop: cupo.disponibleDespuesCop.toString(),
    },
    alertas,
  );
});

async function bloquearAsignacion(
  { tx, workspace }: ContextoAccion,
  asignacionId: string,
) {
  const filas = await tx.query<{
    rubro_id: string;
    proveedor_id: string;
    estado_proveedor: string | null;
    en_lista_restrictiva: boolean | null;
    estado: string;
    solicitada_por: string;
    monto_cop: string;
    pagado_cop: string;
  }>(
    `select a.rubro_id, a.estado, a.solicitada_por, a.monto_cop, a.pagado_cop,
            a.proveedor_id, p.estado as estado_proveedor, p.en_lista_restrictiva
       from asignaciones a join rubros r on r.id = a.rubro_id and r.workspace_id = a.workspace_id
       left join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
      where a.workspace_id = $1 and a.id = $2 for update of a,r`,
    [workspace.id, asignacionId],
  );
  return filas.rows[0];
}

registrarHandler(asignacionAprobar, async (ctx, { asignacionId }) => {
  const { tx, workspace, usuario } = ctx;
  const a = await bloquearAsignacion(ctx, asignacionId);
  if (!a || a.estado !== "apartada")
    return bloqueo(
      "ASIGNACION_NO_APARTADA",
      "Solo se puede aprobar una asignación apartada.",
    );
  const alerta = bloqueoPorEstadoProveedor(
    a.estado_proveedor,
    a.en_lista_restrictiva,
  );
  if (alerta)
    return bloqueo(alerta.codigo, alerta.mensaje, {
      asignacionId,
      proveedorId: a.proveedor_id,
    });
  if (a.solicitada_por === usuario.id)
    return bloqueo(
      "SEGREGACION_DE_FUNCIONES",
      "Quien solicita la asignación no puede aprobarla.",
    );
  // La reserva de cupo se hizo al apartar, incluso si el total bajó después.
  await tx.query(
    "update asignaciones set estado = 'contratada', aprobada_por = $3 where workspace_id = $1 and id = $2",
    [workspace.id, asignacionId, usuario.id],
  );
  await tx.query(
    `update rubros set apartada_cop = apartada_cop - $3, contratada_cop = contratada_cop + $3
      where workspace_id = $1 and id = $2`,
    [workspace.id, a.rubro_id, a.monto_cop],
  );
  return resultado({ asignacionId, estado: "contratada" });
});

registrarHandler(asignacionAnular, async (ctx, { asignacionId }) => {
  const { tx, workspace } = ctx;
  const a = await bloquearAsignacion(ctx, asignacionId);
  if (!a || a.estado === "anulada")
    return bloqueo(
      "ASIGNACION_NO_VIGENTE",
      "No hay una asignación vigente con ese identificador.",
    );
  if (BigInt(a.pagado_cop) !== 0n || a.estado === "pagada")
    return bloqueo(
      "ASIGNACION_CON_PAGOS",
      "No se puede anular una asignación con pagos.",
    );
  await tx.query(
    "update asignaciones set estado = 'anulada' where workspace_id = $1 and id = $2",
    [workspace.id, asignacionId],
  );
  const columna = a.estado === "apartada" ? "apartada_cop" : "contratada_cop";
  await tx.query(
    `update rubros set ${columna} = ${columna} - $3 where workspace_id = $1 and id = $2`,
    [workspace.id, a.rubro_id, a.monto_cop],
  );
  return resultado({
    asignacionId,
    estado: "anulada",
    liberadoCop: a.monto_cop,
  });
});
