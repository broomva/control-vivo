import { expect, test } from "bun:test";
import { escucharVista } from "./ancla";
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

test("el cliente reemplaza #vista al abrir el enlace o al cambiar el fragmento", () => {
  const destinos: string[] = [];
  const enlace = {
    hash: "#vista",
    search: "",
    replace: (url: string | URL) => {
      destinos.push(String(url));
    },
  };
  const navegador = new EventTarget();
  const controlador = new AbortController();
  escucharVista(navegador, enlace, controlador.signal);
  enlace.hash = "#inicio";
  navegador.dispatchEvent(new Event("hashchange"));
  enlace.hash = "#vista";
  enlace.search = "?origen=a%2Bb&origen=";
  navegador.dispatchEvent(new Event("hashchange"));
  controlador.abort();
  navegador.dispatchEvent(new Event("hashchange"));
  expect(destinos).toEqual([
    "/vista#vista",
    "/vista?origen=a%2Bb&origen=#vista",
  ]);
});
