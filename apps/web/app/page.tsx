import { resumirCorte } from "@/components/landing/datos";
import { conservarVista } from "@/components/landing/redireccion";
import { Relato } from "@/components/landing/relato";
import { instantanea } from "@/lib/atlas/instantanea";
import "@/components/landing/relato.css";

export default async function Inicio({ searchParams }: PageProps<"/">) {
  conservarVista(await searchParams);
  return <Relato corte={resumirCorte(await instantanea())} />;
}
