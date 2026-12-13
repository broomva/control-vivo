import { crearHandlerCronCorte } from "./handler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const manejar = crearHandlerCronCorte();

export async function GET(solicitud: Request) {
  return manejar(solicitud);
}

export async function POST(solicitud: Request) {
  return manejar(solicitud);
}
