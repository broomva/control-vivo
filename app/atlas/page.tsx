import { redirect } from "next/navigation";
import { Ciudadana } from "@/components/atlas/ciudadana";
import { Fondos } from "@/components/atlas/fondos";
import { Territorio } from "@/components/atlas/territorio";
import { internas, Vistas } from "@/components/atlas/vistas";
import { instantanea } from "@/lib/atlas/instantanea";
import { enlacePublico } from "@/lib/atlas/sismo";

export default async function Atlas({ searchParams }: PageProps<"/atlas">) {
  const { vista: clave } = await searchParams;
  if (typeof clave === "string" && Object.hasOwn(internas, clave)) {
    redirect(`/mesa/atlas?vista=${clave}`);
  }
  const vista =
    clave === "territorio" || clave === "proveedores" ? clave : "flujo";
  const datos = await instantanea();
  const fuente =
    datos?.meta.fuentes.find((f) => f.id === "jbjy-vk9h") ??
    datos?.meta.fuentes[0];
  const url = fuente && enlacePublico(fuente.url);
  return (
    <Ciudadana atlas>
      <Vistas
        vista={vista}
        fuente={
          datos &&
          fuente && (
            <>
              <span className="sello ok">Datos reales · SECOP II</span>
              <p className="fuentes">
                {url ? (
                  <a href={url} target="_blank" rel="noreferrer">
                    {fuente.nombre} ↗
                  </a>
                ) : (
                  fuente.nombre
                )}{" "}
                · {fuente.publicador} · Corte{" "}
                {datos.meta.corteDatos.slice(0, 10)}
              </p>
            </>
          )
        }
      >
        {!datos ? (
          <p aria-live="polite">El corte de SECOP II aún no está disponible.</p>
        ) : vista === "flujo" ? (
          <Fondos datos={datos} />
        ) : (
          <Territorio
            key={vista}
            datos={datos}
            senales={vista === "proveedores"}
          />
        )}
      </Vistas>
    </Ciudadana>
  );
}
