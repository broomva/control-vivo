import { conLectura, INSCRIPCION_SECOP_PROVEEDOR } from "@control-vivo/kernel";
import {
  esPersonaJuridica,
  partePublica,
  type RegistroParte,
} from "@control-vivo/ontology";
import { exigirSesionLectura, fechaIso, respuestaJson } from "../compartido";

/**
 * Pendientes operativos del espacio de trabajo: asignaciones abiertas
 * (`apartada` o `contratada`) y facturas en estado `registrada` o `en_revision`.
 * Cada unión exige coincidencia de `workspace_id` para mantener aislamiento.
 *
 * Privacidad (Class D): tanto aportantes como proveedores pasan por la única
 * función canónica `partePublica` (`packages/ontology/src/privacidad.ts`), y no
 * se devuelven números de documento (`nit`, `nit_emisor`) por esta lectura.
 * Para el detalle con documento el funcionario ingresa a la Mesa con sesión.
 */
export async function GET(solicitud: Request) {
  const acceso = await exigirSesionLectura(solicitud);
  if ("respuesta" in acceso) {
    return acceso.respuesta;
  }

  const { workspaceId } = acceso.sesion;

  const datos = await conLectura(async (tx) => {
    const asignaciones = await tx.query<{
      id: string;
      rubro_id: string;
      rubro_codigo: string;
      rubro_nombre: string;
      actor_id: string;
      actor_nombre: string;
      actor_tipo: string;
      proveedor_id: string;
      proveedor_razon_social: string;
      proveedor_verificacion: unknown;
      proveedor_inscripcion_secop: boolean;
      concepto: string;
      municipio: string;
      cantidad: string | null;
      unidad: string | null;
      precio_unitario_cop: string | null;
      monto_cop: string;
      pagado_cop: string;
      estado: "apartada" | "contratada";
      solicitada_por: string;
      aprobada_por: string | null;
      creado_en: Date | string;
    }>(
      `select a.id, a.rubro_id, r.codigo as rubro_codigo, r.nombre as rubro_nombre,
              a.actor_id, ac.nombre as actor_nombre, ac.tipo as actor_tipo,
              a.proveedor_id, p.razon_social as proveedor_razon_social,
              p.verificacion as proveedor_verificacion,
              ${INSCRIPCION_SECOP_PROVEEDOR} as proveedor_inscripcion_secop,
              a.concepto, a.municipio, a.cantidad::text as cantidad, a.unidad,
              a.precio_unitario_cop::text as precio_unitario_cop,
              a.monto_cop::text as monto_cop, a.pagado_cop::text as pagado_cop,
              a.estado, a.solicitada_por, a.aprobada_por, a.creado_en
         from asignaciones a
         join rubros r on r.id = a.rubro_id and r.workspace_id = a.workspace_id
         join actores ac on ac.id = a.actor_id and ac.workspace_id = a.workspace_id
         join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
        where a.workspace_id = $1
          and a.estado in ('apartada', 'contratada')
        order by a.creado_en desc, a.id desc`,
      [workspaceId],
    );

    const facturas = await tx.query<{
      id: string;
      asignacion_id: string;
      asignacion_concepto: string;
      asignacion_estado: string;
      asignacion_monto_cop: string;
      numero: string;
      tipo: string;
      cufe: string;
      monto_cop: string;
      fecha: string;
      verificacion_dian: Record<string, unknown>;
      estado: "registrada" | "en_revision";
      creado_en: Date | string;
    }>(
      `select f.id, f.asignacion_id,
              a.concepto as asignacion_concepto,
              a.estado as asignacion_estado,
              a.monto_cop::text as asignacion_monto_cop,
              f.numero, f.tipo, f.cufe,
              f.monto_cop::text as monto_cop,
              to_char(f.fecha, 'YYYY-MM-DD') as fecha,
              f.verificacion_dian, f.estado, f.creado_en
         from facturas f
         join asignaciones a
           on a.id = f.asignacion_id and a.workspace_id = f.workspace_id
        where f.workspace_id = $1
          and f.estado in ('registrada', 'en_revision')
        order by f.creado_en desc, f.id desc`,
      [workspaceId],
    );

    let montoAsignacionesAbiertas = 0n;
    const asignacionesAbiertas = asignaciones.rows.map((fila) => {
      const monto = BigInt(fila.monto_cop);
      const pagado = BigInt(fila.pagado_cop);
      const saldoPorPagar = monto - pagado;
      montoAsignacionesAbiertas += monto;

      const registroActor: RegistroParte = {
        clase: "aportante",
        id: fila.actor_id,
        nombre: fila.actor_nombre,
        tipo: fila.actor_tipo,
      };
      const actor = partePublica(registroActor);
      const registroProveedor: RegistroParte = {
        clase: "proveedor",
        id: fila.proveedor_id,
        nombre: fila.proveedor_razon_social,
        verificacion: fila.proveedor_verificacion,
        inscripcionSecop: fila.proveedor_inscripcion_secop,
      };
      const proveedor = partePublica(registroProveedor);

      return {
        id: fila.id,
        rubroId: fila.rubro_id,
        rubroCodigo: fila.rubro_codigo,
        rubroNombre: fila.rubro_nombre,
        actorId: fila.actor_id,
        actorEsPersonaJuridica: esPersonaJuridica(registroActor),
        actorNombre: actor.nombre,
        proveedorId: fila.proveedor_id,
        proveedorEsPersonaJuridica: esPersonaJuridica(registroProveedor),
        proveedorNombre: proveedor.nombre,
        proveedorRazonSocial: proveedor.publica ? proveedor.nombre : null,
        concepto: fila.concepto,
        municipio: fila.municipio,
        cantidad: fila.cantidad,
        unidad: fila.unidad,
        precioUnitarioCop: fila.precio_unitario_cop,
        montoCop: fila.monto_cop,
        pagadoCop: fila.pagado_cop,
        saldoPorPagarCop: saldoPorPagar.toString(),
        estado: fila.estado,
        solicitadaPor: fila.solicitada_por,
        aprobadaPor: fila.aprobada_por,
        creadoEn: fechaIso(fila.creado_en),
      };
    });

    let montoFacturasPendientes = 0n;
    const facturasPendientes = facturas.rows.map((fila) => {
      montoFacturasPendientes += BigInt(fila.monto_cop);
      return {
        id: fila.id,
        asignacionId: fila.asignacion_id,
        asignacionConcepto: fila.asignacion_concepto,
        asignacionEstado: fila.asignacion_estado,
        asignacionMontoCop: fila.asignacion_monto_cop,
        numero: fila.numero,
        tipo: fila.tipo,
        cufe: fila.cufe,
        montoCop: fila.monto_cop,
        fecha: fila.fecha,
        verificacionDian: fila.verificacion_dian ?? {},
        estado: fila.estado,
        creadoEn: fechaIso(fila.creado_en),
      };
    });

    return {
      workspaceId,
      asignacionesAbiertas,
      facturasPendientes,
      totales: {
        asignacionesAbiertas: asignacionesAbiertas.length,
        facturasPendientes: facturasPendientes.length,
        montoAsignacionesAbiertasCop: montoAsignacionesAbiertas.toString(),
        montoFacturasPendientesCop: montoFacturasPendientes.toString(),
      },
      consultadoEn: new Date().toISOString(),
    };
  });

  return respuestaJson(datos);
}
