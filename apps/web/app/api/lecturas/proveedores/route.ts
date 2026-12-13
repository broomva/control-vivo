import { conLectura, INSCRIPCION_SECOP_PROVEEDOR } from "@control-vivo/kernel";
import {
  esPersonaJuridica,
  partePublica,
  type RegistroParte,
} from "@control-vivo/ontology";
import {
  exigirSesionLectura,
  fechaIso,
  respuestaError,
  respuestaJson,
} from "../compartido";

const ESTADOS_PROVEEDOR = new Set([
  "precalificado",
  "nuevo_en_revision",
  "rechazado",
]);

interface VerificacionProveedorSegura {
  simulado: boolean;
  fuente?: string;
  estadoRues?: string;
  matriculaActiva?: boolean;
  alerta?: string;
  verificadoEn?: string;
}

/**
 * Lista blanca estricta para la verificación del proveedor: expone únicamente
 * identidad empresarial y estado registral, nunca nombres de representantes
 * legales, beneficiarios finales ni propietarios.
 */
function resumirVerificacion(
  cruda: Record<string, unknown> | null | undefined,
): VerificacionProveedorSegura {
  const fuente = cruda ?? {};
  const salida: VerificacionProveedorSegura = {
    simulado: typeof fuente.simulado === "boolean" ? fuente.simulado : true,
  };
  if (typeof fuente.fuente === "string") {
    salida.fuente = fuente.fuente;
  }
  const estadoRues =
    typeof fuente.estadoRues === "string"
      ? fuente.estadoRues
      : typeof fuente.rues === "string"
        ? fuente.rues
        : undefined;
  if (estadoRues !== undefined) {
    salida.estadoRues = estadoRues;
  }
  if (typeof fuente.matriculaActiva === "boolean") {
    salida.matriculaActiva = fuente.matriculaActiva;
  }
  if (typeof fuente.alerta === "string") {
    salida.alerta = fuente.alerta;
  }
  if (typeof fuente.verificadoEn === "string") {
    salida.verificadoEn = fuente.verificadoEn;
  }
  return salida;
}

/**
 * Proveedores inscritos en el espacio de trabajo. Acepta `?nit=` para consulta
 * puntual y `?estado=` para filtrar por estado de validación.
 */
export async function GET(solicitud: Request) {
  const acceso = await exigirSesionLectura(solicitud);
  if ("respuesta" in acceso) {
    return acceso.respuesta;
  }

  const url = new URL(solicitud.url);
  const nitRaw = url.searchParams.get("nit");
  const nit = nitRaw !== null && nitRaw.trim() !== "" ? nitRaw.trim() : null;
  const estadoRaw = url.searchParams.get("estado");
  const estado =
    estadoRaw !== null && estadoRaw.trim() !== "" ? estadoRaw.trim() : null;

  if (estado !== null && !ESTADOS_PROVEEDOR.has(estado)) {
    return respuestaError(
      "PARAMETRO_INVALIDO",
      "El parámetro 'estado' debe ser 'precalificado', 'nuevo_en_revision' o 'rechazado'.",
      400,
    );
  }

  const { workspaceId } = acceso.sesion;

  const proveedores = await conLectura(async (tx) => {
    const condiciones: string[] = ["p.workspace_id = $1"];
    const parametros: unknown[] = [workspaceId];

    if (nit !== null) {
      parametros.push(nit);
      condiciones.push(`p.nit = $${parametros.length}`);
    }

    if (estado !== null) {
      parametros.push(estado);
      condiciones.push(`p.estado = $${parametros.length}`);
    }

    const filas = await tx.query<{
      id: string;
      inscripcion_secop: boolean;
      razon_social: string;
      fecha_constitucion: string;
      actividad_ciiu: string;
      estado: "precalificado" | "nuevo_en_revision" | "rechazado";
      monto_maximo_cop: string;
      comprometido_cop: string;
      verificacion: Record<string, unknown>;
      inscrito_en: Date | string;
    }>(
      `select p.id, p.razon_social,
              ${INSCRIPCION_SECOP_PROVEEDOR} as inscripcion_secop,
              to_char(p.fecha_constitucion, 'YYYY-MM-DD') as fecha_constitucion,
              p.actividad_ciiu, p.estado,
              p.monto_maximo_cop::text as monto_maximo_cop,
              coalesce(
                sum(a.monto_cop) filter (where a.estado <> 'anulada'),
                0
              )::text as comprometido_cop,
              p.verificacion, p.inscrito_en
         from proveedores p
         left join asignaciones a
           on a.workspace_id = p.workspace_id and a.proveedor_id = p.id
        where ${condiciones.join(" and ")}
        group by p.id
        order by p.inscrito_en desc, p.razon_social asc`,
      parametros,
    );

    return filas.rows.map((fila) => {
      const maximo = BigInt(fila.monto_maximo_cop);
      const comprometido = BigInt(fila.comprometido_cop);
      const disponible = maximo > comprometido ? maximo - comprometido : 0n;
      const registroProveedor: RegistroParte = {
        clase: "proveedor",
        id: fila.id,
        nombre: fila.razon_social,
        verificacion: fila.verificacion,
        inscripcionSecop: fila.inscripcion_secop,
      };
      const proveedor = partePublica(registroProveedor);
      return {
        id: fila.id,
        esPersonaJuridica: esPersonaJuridica(registroProveedor),
        nombre: proveedor.nombre,
        razonSocial: proveedor.publica ? proveedor.nombre : null,
        fechaConstitucion: fila.fecha_constitucion,
        actividadCiiu: fila.actividad_ciiu,
        estado: fila.estado,
        montoMaximoCop: fila.monto_maximo_cop,
        comprometidoCop: fila.comprometido_cop,
        disponibleProveedorCop: disponible.toString(),
        verificacion: resumirVerificacion(fila.verificacion),
        inscritoEn: fechaIso(fila.inscrito_en),
      };
    });
  });

  return respuestaJson({
    workspaceId,
    filtroEstado: estado,
    total: proveedores.length,
    proveedores,
    consultadoEn: new Date().toISOString(),
  });
}
