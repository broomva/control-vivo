import {
  consultarAlojamiento,
  ensayarRetiro,
  resumirCorte,
} from "@/components/landing/datos";
import { conservarVista } from "@/components/landing/redireccion";
import { Relato } from "@/components/landing/relato";
import { instantanea } from "@/lib/atlas/instantanea";
import { WORKSPACE_DEMO } from "@/lib/sesion";
import { leerVistaCiudadana } from "@/lib/vista";
import "@/components/landing/relato.css";

export default async function Inicio({ searchParams }: PageProps<"/">) {
  conservarVista(await searchParams);
  const [datos, demo] = await Promise.all([
    instantanea(),
    leerVistaCiudadana(WORKSPACE_DEMO, {}).catch(() => undefined),
  ]);
  return (
    <Relato
      corte={resumirCorte(datos)}
      retiro={ensayarRetiro(demo)}
      alojamiento={consultarAlojamiento(demo)}
    />
  );
}
