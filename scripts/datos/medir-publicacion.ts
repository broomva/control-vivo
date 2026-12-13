import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { partePublica } from "@control-vivo/ontology";
import { consultarPaginado } from "./socrata";
import { type ContratoCrudo, FILTRO_CORE } from "./transformar";

// Ejecutar desde la raíz. El corte base debe estar en el historial local.
const ruta = "apps/web/public/datos/sismo/";
const base = "608f071c1cf1537e3377aa034442cdb4be898115";

interface Contrato {
  id: string;
  entidad: { nombre: string };
  proveedor: {
    id: string;
    nombre: string | null;
    motivoAnonimizacion?: string;
    clasificacion?: string;
  };
  valorCop: string;
  pagadoCop: string | null;
  facturadoCop: string | null;
}

function medir(ref?: string) {
  function leer(archivo: string) {
    const path = ruta + archivo;
    return JSON.parse(
      ref
        ? execFileSync("git", ["show", `${ref}:${path}`], {
            encoding: "utf8",
            maxBuffer: 8 * 1024 * 1024,
          })
        : readFileSync(path, "utf8"),
    );
  }
  const contratos: Contrato[] = leer("contratos.json");
  const facturas: { id: string }[] = leer("facturas.json").registros;
  const porId = new Map(contratos.map((c) => [c.id, c]));
  if (porId.size !== contratos.length || facturas.some((f) => !porId.has(f.id)))
    throw new Error("Contrato repetido o factura sin contrato");
  const motivos = contratos
    .filter((c) => !c.proveedor.nombre)
    .map(({ proveedor: p }) => p.motivoAnonimizacion ?? p.clasificacion);
  const resumen = {
    contratos: contratos.length,
    conNombre: contratos.filter((c) => c.proveedor.nombre?.trim()).length,
    conIdPn: contratos.filter((c) => /^pn-/.test(c.proveedor.id)).length,
    personaNaturalSinNombre: motivos.filter((m) => m === "persona_natural")
      .length,
    contradiccionSinNombre: motivos.filter(
      (m) => m === "declaraciones_contradictorias",
    ).length,
    sinVerificarSinNombre: motivos.filter(
      (m) => m === "sin_declaracion_verificada",
    ).length,
    facturasPublicadas: facturas.length,
    contratosConFacturaPublicada: new Set(facturas.map((f) => f.id)).size,
  };
  return { resumen, porId };
}

const antes = medir(base);
const despues = medir();
console.table({ antes: antes.resumen, despues: despues.resumen });
let cambios = 0;
for (const [id, c] of antes.porId) {
  const d = despues.porId.get(id);
  if (
    !d ||
    c.valorCop !== d.valorCop ||
    c.facturadoCop !== d.facturadoCop ||
    c.pagadoCop !== d.pagadoCop
  )
    cambios++;
}
console.log({ contratosAusentesOConMontosDistintos: cambios });
if (
  cambios ||
  despues.resumen.conIdPn ||
  despues.resumen.conNombre !== 978 ||
  despues.porId.size !== antes.porId.size
)
  process.exitCode = 1;

if (process.argv.includes("--verificar")) {
  const fuente = await consultarPaginado<ContratoCrudo>({
    datasetId: "jbjy-vk9h",
    select: ["id_contrato", "nombre_entidad", "proveedor_adjudicado"],
    where: FILTRO_CORE,
    order: "id_contrato",
    verificarConteo: true,
    claveUnica: "id_contrato",
  });
  const porId = new Map(fuente.map((f) => [f.id_contrato, f]));
  let diferencias = 0;
  let sinNombrePublicable = 0;
  for (const [id, c] of despues.porId) {
    const registro = porId.get(id);
    const proveedor = partePublica({
      clase: "proveedor",
      id: c.proveedor.id,
      nombre: registro?.proveedor_adjudicado ?? "",
      verificacion: null,
    });
    if (!proveedor.publica) sinNombrePublicable++;
    if (
      !registro ||
      (proveedor.nombre || null) !== c.proveedor.nombre ||
      registro?.nombre_entidad !== c.entidad.nombre
    )
      diferencias++;
  }
  console.log({
    sinNombrePublicable,
    diferenciasConNombresPublicablesDeSecop: diferencias,
  });
  if (diferencias) process.exitCode = 1;
}
