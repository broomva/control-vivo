import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Ciudadana } from "@/components/atlas/ciudadana";
import { Fondos } from "@/components/atlas/fondos";
import { SinMedidaDelReto } from "@/components/atlas/meta-del-reto";
import { Territorio } from "@/components/atlas/territorio";
import { internas, Vistas } from "@/components/atlas/vistas";
import { FrescuraCorte } from "@/components/frescura-corte";
import { instantanea } from "@/lib/atlas/instantanea";
import { leerCoberturaDeLaMeta } from "@/lib/atlas/meta-del-reto";
import { enlacePublico } from "@/lib/atlas/sismo";
import { leerUltimaSincronizacionPublica } from "@/lib/corte";

export const metadata: Metadata = {
  title: "Atlas de la emergencia · Control Vivo",
};

export default async function Atlas({ searchParams }: PageProps<"/atlas">) {
  const { vista: clave, municipio } = await searchParams;
  if (typeof clave === "string" && Object.hasOwn(internas, clave)) {
    redirect(`/mesa/atlas?vista=${clave}`);
  }
  const vista =
    clave === "proveedores"
      ? "proveedores"
      : clave === "territorio" || municipio !== undefined
        ? "territorio"
        : "flujo";
  const [datos, cobertura, sincronizacion] = await Promise.all([
    instantanea(),
    leerCoberturaDeLaMeta(),
    leerUltimaSincronizacionPublica(),
  ]);
  const fuente =
    datos?.meta.fuentes.find((f) => f.id === "jbjy-vk9h") ??
    datos?.meta.fuentes[0];
  const incluyeI = datos?.contratos.some((c) => c.plataforma === "secop_i");
  const incluyeII = datos?.contratos.some((c) => c.plataforma !== "secop_i");
  const plataforma = incluyeI
    ? incluyeII
      ? "SECOP I y II"
      : "SECOP I"
    : "SECOP II";
  const fuentes =
    datos?.meta.fuentes.filter(
      (f) =>
        (incluyeII && f === fuente) ||
        (incluyeI &&
          /\bSECOP I\b/i.test(f.nombre) &&
          !/multas|sanciones/i.test(f.nombre)),
    ) ?? [];
  return (
    <Ciudadana atlas>
      <Vistas
        vista={vista}
        fuente={
          datos &&
          fuente && (
            <>
              <span className="sello ok">Datos reales · {plataforma}</span>
              <p className="fuentes">
                {fuentes.map((f) => {
                  const url = enlacePublico(f.url);
                  return (
                    <span key={f.id}>
                      {url ? (
                        <a href={url} target="_blank" rel="noopener noreferrer">
                          {f.nombre} ↗
                        </a>
                      ) : (
                        f.nombre
                      )}{" "}
                      · {f.publicador} ·{" "}
                    </span>
                  );
                })}
                <FrescuraCorte
                  sincronizadoEn={sincronizacion?.terminadoEn}
                  respaldo={`Corte ${datos.meta.corteDatos.slice(0, 10)}`}
                />
              </p>
              {cobertura ? <SinMedidaDelReto cobertura={cobertura} /> : null}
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
            key={JSON.stringify([vista, municipio])}
            datos={datos}
            senales={vista === "proveedores"}
            municipio={Array.isArray(municipio) ? "" : municipio}
          />
        )}
      </Vistas>
    </Ciudadana>
  );
}
