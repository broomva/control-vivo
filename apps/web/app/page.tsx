import type { Metadata } from "next";
import { resumirCorte } from "@/components/landing/datos";
import { conservarVista } from "@/components/landing/redireccion";
import { leerReglas } from "@/components/landing/reglas";
import { Relato } from "@/components/landing/relato";
import { instantanea } from "@/lib/atlas/instantanea";
import "@/components/landing/relato.css";

export const metadata: Metadata = {
  title: "Control Vivo · Control del gasto de emergencia",
};

export default async function Inicio({ searchParams }: PageProps<"/">) {
  conservarVista(await searchParams);
  const datos = await instantanea();
  const corte = resumirCorte(datos);
  return <Relato corte={corte} reglas={corte ? await leerReglas(datos) : []} />;
}
