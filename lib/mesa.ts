import { redirect } from "next/navigation";
import { type Sesion, sesionActual } from "./sesion";

/** La sesión de una página de la Mesa. Sin sesión, a /entrar. */
export async function sesionMesa(): Promise<Sesion> {
  const sesion = await sesionActual();
  if (!sesion) {
    redirect("/entrar");
  }
  return sesion;
}
