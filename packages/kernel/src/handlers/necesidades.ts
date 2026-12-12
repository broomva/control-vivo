import { municipioPorCodigo, necesidadRegistrar } from "@control-vivo/ontology";
import { registrarHandler } from "../ejecutor";
import { bloqueo, resultado } from "./presupuesto/comun";

registrarHandler(
  necesidadRegistrar,
  async (
    { tx, workspace, usuario },
    { municipioCodigo, municipio, concepto, cantidad, unidad, prioridad },
  ) => {
    const oficial = municipioPorCodigo(municipioCodigo);
    if (!oficial) {
      return bloqueo(
        "MUNICIPIO_NO_CORRESPONDE",
        "El código no figura en DIVIPOLA.",
      );
    }
    if (municipio !== undefined) {
      const { rows } = await tx.query<{ coincide: boolean }>(
        "select clave_necesidad($1) = clave_necesidad($2) as coincide",
        [municipio, oficial.municipio],
      );
      if (!rows[0].coincide) {
        return bloqueo(
          "MUNICIPIO_NO_CORRESPONDE",
          "El municipio indicado no corresponde al código DIVIPOLA.",
        );
      }
    }
    const registro = await tx.query<{ id: string }>(
      `insert into necesidades (workspace_id, municipio_codigo, municipio, concepto, cantidad, unidad, prioridad, reportada_por)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (workspace_id, municipio_codigo, clave_necesidad(concepto), clave_necesidad(unidad))
       where estado = 'vigente' do nothing
     returning id`,
      [
        workspace.id,
        municipioCodigo,
        oficial.municipio,
        concepto,
        cantidad,
        unidad,
        prioridad,
        usuario.id,
      ],
    );
    if (!registro.rowCount) {
      return bloqueo(
        "NECESIDAD_DUPLICADA",
        "Ya se reportó este bien en el municipio con esa unidad. Revise la cobertura antes de volver a solicitarlo.",
      );
    }
    return resultado({ necesidadId: registro.rows[0].id });
  },
);
