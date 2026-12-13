import { redirect } from "next/navigation";
import { conservarVista } from "@/components/landing/redireccion";

export default async function Inicio({ searchParams }: PageProps<"/">) {
  conservarVista(await searchParams);
  redirect("/vista");
}
