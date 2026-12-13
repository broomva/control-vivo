import type { Metadata } from "next";
import { cache } from "react";
import { alcanceSecop, resumirCorte } from "@/components/landing/datos";
import { conservarVista } from "@/components/landing/redireccion";
import { leerReglas } from "@/components/landing/reglas";
import { Relato } from "@/components/landing/relato";
import { instantanea } from "@/lib/atlas/instantanea";
import "@/components/landing/relato.css";

const leerPortada = cache(async () => {
  const datos = await instantanea();
  return { datos, corte: resumirCorte(datos) };
});

export async function generateMetadata(): Promise<Metadata> {
  const { corte } = await leerPortada();
  const description = alcanceSecop(corte);
  return {
    title: "Control Vivo · Control del gasto de emergencia",
    description,
    openGraph: { description },
  };
}

export default async function Inicio({ searchParams }: PageProps<"/">) {
  conservarVista(await searchParams);
  const { datos, corte } = await leerPortada();
  return <Relato corte={corte} reglas={corte ? await leerReglas(datos) : []} />;
}
