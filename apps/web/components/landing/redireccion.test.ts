import { expect, test } from "bun:test";
import { conservarVista } from "./redireccion";

test("todo filtro antiguo redirige en el servidor con la consulta completa", () => {
  for (const clave of ["aportante", "rubro", "estado", "compra"]) {
    const consulta = { [clave]: ["", "a & b"], origen: "Acción+" };
    let digest: string | undefined;
    try {
      conservarVista(consulta);
    } catch (error) {
      digest = (error as { digest?: string }).digest;
    }
    expect(digest).toContain(
      `;/vista?${clave}=&${clave}=a+%26+b&origen=Acci%C3%B3n%2B;307;`,
    );
  }
  expect(conservarVista({ origen: "campaña" })).toBeUndefined();
});
